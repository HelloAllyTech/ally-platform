import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CAPTURE_LIMITS, type IdeaState } from '../capture/capture.constants';
import { CaptureService } from '../capture/capture.service';
import type {
  CaptureStorePort,
  IdeaPatch,
  IdeaRow,
  LinkRow,
  SimilarRow,
} from '../capture/capture.store';
import type { CaptureUnderstanderPort } from '../capture/capture.understander';

const ME = 7;
const SOMEONE_ELSE = 8;
const TYPES = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    key: 'feature',
    name: 'Feature',
  },
  { id: '22222222-2222-4222-8222-222222222222', key: 'bug', name: 'Bug' },
];

/** In-memory store with the same scoping as CaptureStore. */
class MemoryStore implements CaptureStorePort {
  rows: (IdeaRow & { archivedAt?: Date | null })[] = [];
  links_: {
    ideaId: string;
    linkedId: string;
    kind: string;
    createdBy: number;
  }[] = [];
  private n = 0;
  async currentTypes() {
    return TYPES;
  }
  async areas() {
    return ['Courses › Assessments'];
  }
  async understandCallsSince(userId: number, since: Date) {
    return this.rows.filter(
      (r) =>
        r.ownerUserId === userId &&
        r.createdAt >= since &&
        (r.understanding as { called?: boolean } | null)?.called === true,
    ).length;
  }
  async insert(row: {
    words: string;
    source: 'typed' | 'spoken';
    title: string;
    ownerUserId: number;
  }) {
    this.n += 1;
    const created: IdeaRow = {
      id: `00000000-0000-4000-8000-${String(this.n).padStart(12, '0')}`,
      state: 'not_started',
      typeId: null,
      area: null,
      understanding: null,
      readyForInterviewAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...row,
    };
    this.rows.push(created);
    return { ...created };
  }
  async update(id: string, patch: IdeaPatch & { understanding?: unknown }) {
    const row = this.rows.find((r) => r.id === id)!;
    for (const [k, v] of Object.entries(patch)) {
      if (v !== undefined) (row as unknown as Record<string, unknown>)[k] = v;
    }
  }
  async find(id: string) {
    const row = this.rows.find((r) => r.id === id && !r.archivedAt);
    return row ? { ...row } : null;
  }
  async listOwn(userId: number, state: IdeaState | null) {
    return this.rows
      .filter(
        (r) =>
          r.ownerUserId === userId &&
          !r.archivedAt &&
          (state === null || r.state === state),
      )
      .reverse();
  }
  async similarCandidates(excludeId: string): Promise<SimilarRow[]> {
    return this.rows
      .filter((r) => r.id !== excludeId)
      .map((r) => ({
        id: r.id,
        state: r.state,
        title: r.title,
        words: r.words,
        ownerUserId: r.ownerUserId,
        ownerName: r.ownerUserId === ME ? 'Me' : 'Priya',
        createdAt: r.createdAt,
      }));
  }
  async links(ideaId: string): Promise<LinkRow[]> {
    return this.links_
      .filter((l) => l.ideaId === ideaId)
      .map((l) => {
        const row = this.rows.find((r) => r.id === l.linkedId)!;
        return {
          linkedId: l.linkedId,
          kind: l.kind,
          title: row.title,
          linkedState: row.state,
          ownerName: 'Priya',
          createdAt: new Date(),
        };
      });
  }
  async addLink(link: {
    ideaId: string;
    linkedId: string;
    kind: string;
    createdBy: number;
  }) {
    if (
      !this.links_.some(
        (l) => l.ideaId === link.ideaId && l.linkedId === link.linkedId,
      )
    )
      this.links_.push(link);
  }
  async removeLink(ideaId: string, linkedId: string) {
    this.links_ = this.links_.filter(
      (l) => !(l.ideaId === ideaId && l.linkedId === linkedId),
    );
  }
  async deleteFacts() {
    return { opportunity: false, imported: false };
  }
  async deleteIdea(): Promise<never> {
    throw new Error('capture-delete.spec.ts covers deletes');
  }
  /** Hub-fixes 12-10: ideas with an Opportunity, and the cards closing withdrew. */
  opportunityIdeas = new Set<string>();
  waitingCards = new Map<string, number>();
  async closeIdea(ideaId: string, userId: number) {
    const row = this.rows.find((r) => r.id === ideaId);
    if (!row) return { closed: false as const, reason: 'not_found' as const };
    if (row.ownerUserId !== userId)
      return { closed: false as const, reason: 'not_owner' as const };
    if (row.state !== 'not_started' && row.state !== 'in_interview')
      return { closed: false as const, reason: 'state' as const };
    if (this.opportunityIdeas.has(ideaId))
      return { closed: false as const, reason: 'opportunity' as const };
    row.state = 'closed';
    const n = this.waitingCards.get(ideaId) ?? 0;
    this.waitingCards.set(ideaId, 0);
    return { closed: true as const, withdrawnCards: n, withdrawnDecisions: 0 };
  }
}

const answer = (body: Record<string, unknown>) =>
  jest.fn(async () => ({ text: JSON.stringify(body), model: 'gpt-4o-mini' }));

function setup(
  understand: CaptureUnderstanderPort['understand'] = answer({
    title: 'Quiz scores for funder reports',
    type: 'feature',
    area: 'Courses › Assessments',
  }),
) {
  const store = new MemoryStore();
  const understander = { understand: jest.fn(understand) };
  const service = new CaptureService(store, understander);
  return { store, understander, service };
}

const WORDS =
  'Trainers keep asking how to get quiz scores out for their funder reports. They screenshot it.';

describe('CaptureService', () => {
  it("lists each idea with its latest activity, for the Roadmap list's order (chunk 10d)", async () => {
    const { service, store } = setup();
    await service.capture(ME, { words: WORDS });
    const [plain] = await service.list(ME, {});
    // No question yet: its last change is its activity.
    expect(plain.activityAt).toEqual(store.rows[0].updatedAt);
    const answered = new Date('2026-12-09T11:00:00Z');
    store.rows[0].activityAt = answered;
    expect((await service.list(ME, {}))[0].activityAt).toEqual(answered);
  });

  it("shows an imported idea the old item's full title when the import shortened it (chunk 10d)", async () => {
    const full = `${'Coaching rubric presets for the most common competencies '.repeat(3)}so managers stop hand-building rubrics`;
    const { service, store } = setup();
    const made = await service.capture(ME, { words: WORDS });
    const views = jest.fn(async () => new Map([['OPP-0823', { title: full }]]));
    const withLink = new CaptureService(store, { understand: jest.fn() }, {
      views,
    } as never);
    const row = store.rows[0];
    row.oldRoadmapCode = 'OPP-0823';
    row.title = `${full.slice(0, 119)}…`;
    expect((await withLink.detail(ME, made.idea.id)).idea.title).toBe(full);

    // A title the import kept whole, or a pointer to an app user's report, is never replaced.
    row.title = 'An app user’s report (OPP-0823)';
    expect((await withLink.detail(ME, made.idea.id)).idea.title).toBe(
      row.title,
    );
    // Nor when the old read fails: the stored title still answers.
    row.title = `${full.slice(0, 119)}…`;
    views.mockRejectedValueOnce(new Error('down'));
    expect((await withLink.detail(ME, made.idea.id)).idea.title).toBe(
      row.title,
    );
    expect(views).toHaveBeenCalledTimes(2);
  });

  it('saves the words as an idea and returns what was understood', async () => {
    const { service, store, understander } = setup();
    const result = await service.capture(ME, {
      words: `  ${WORDS} `,
      source: 'spoken',
    });
    expect(result.idea).toMatchObject({
      kind: 'idea',
      status: 'new',
      title: 'Quiz scores for funder reports',
      words: WORDS,
      source: 'spoken',
      type: TYPES[0],
      area: 'Courses › Assessments',
    });
    expect(result.understood).toEqual({
      called: true,
      skipped: null,
      title: true,
      type: true,
      area: true,
    });
    expect(understander.understand).toHaveBeenCalledWith(
      expect.objectContaining({ words: WORDS, types: TYPES }),
    );
    expect(store.rows[0].understanding).toMatchObject({
      called: true,
      model: 'gpt-4o-mini',
    });
  });

  it('refuses empty words and saves nothing', async () => {
    const { service, store } = setup();
    await expect(service.capture(ME, { words: '   ' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(store.rows).toHaveLength(0);
  });

  it('keeps the capture when the call fails: a title cut from the words, no type', async () => {
    const { service, store } = setup(async () => {
      throw new Error('timeout');
    });
    const result = await service.capture(ME, { words: WORDS });
    expect(store.rows).toHaveLength(1);
    expect(result.idea).toMatchObject({
      title:
        'Trainers keep asking how to get quiz scores out for their funder reports',
      type: null,
      area: null,
      source: 'typed',
    });
    expect(result.understood).toMatchObject({
      called: true,
      skipped: 'failed',
      type: false,
    });
  });

  it('drops a type the model made up', async () => {
    const { service } = setup(answer({ title: 'x', type: 'epic', area: '' }));
    const result = await service.capture(ME, { words: WORDS });
    expect(result.idea.type).toBeNull();
    expect(result.understood).toMatchObject({
      title: true,
      type: false,
      area: false,
    });
  });

  it('stops calling the model past the daily cap, and still saves', async () => {
    const { service, store, understander } = setup();
    for (let i = 0; i < CAPTURE_LIMITS.DAILY_UNDERSTAND_CAP; i += 1) {
      await store.insert({
        words: 'w',
        source: 'typed',
        title: 't',
        ownerUserId: ME,
      });
      await store.update(store.rows[i].id, { understanding: { called: true } });
    }
    // Someone else's calls don't count against me.
    await store.insert({
      words: 'w',
      source: 'typed',
      title: 't',
      ownerUserId: SOMEONE_ELSE,
    });
    const result = await service.capture(ME, { words: WORDS });
    expect(understander.understand).not.toHaveBeenCalled();
    expect(result.understood).toMatchObject({
      called: false,
      skipped: 'daily_cap',
    });
    expect(store.rows).toHaveLength(CAPTURE_LIMITS.DAILY_UNDERSTAND_CAP + 2);
  });

  it('shows similar earlier ideas, including other people’s, and links one as evidence', async () => {
    const { service, store } = setup();
    const note = await store.insert({
      words: 'Quarterly funder report is built by hand from quiz scores',
      source: 'typed',
      title: 'Funder report built by hand',
      ownerUserId: SOMEONE_ELSE,
    });
    await store.insert({
      words: 'Login OTP takes too long on Jio',
      source: 'typed',
      title: 'OTP slow',
      ownerUserId: ME,
    });
    const result = await service.capture(ME, { words: WORDS });
    expect(result.similar).toEqual([
      expect.objectContaining({
        id: note.id,
        state: 'not_started',
        mine: false,
        ownerName: 'Priya',
        linked: false,
      }),
    ]);

    await service.link(ME, result.idea.id, note.id);
    const detail = await service.detail(ME, result.idea.id);
    expect(detail.links).toEqual([
      expect.objectContaining({ id: note.id, state: 'not_started' }),
    ]);
    expect(detail.similar[0].linked).toBe(true);

    await service.unlink(ME, result.idea.id, note.id);
    expect((await service.detail(ME, result.idea.id)).links).toEqual([]);
    await expect(
      service.link(ME, result.idea.id, result.idea.id),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('saves a capture as a Not started idea; starting the interview moves it to In interview (HP10)', async () => {
    const { service } = setup();
    const { idea } = await service.capture(ME, { words: WORDS });
    expect(idea).toMatchObject({ state: 'not_started', kind: 'idea' });
    expect(await service.list(ME, {})).toHaveLength(1);
    expect(await service.list(ME, { state: 'not_started' })).toHaveLength(1);
    expect(await service.list(ME, { state: 'in_interview' })).toHaveLength(0);

    const started = await service.startInterview(
      ME,
      idea.id,
      new Date('2026-12-07T10:00:00Z'),
    );
    expect(started).toMatchObject({
      state: 'in_interview',
      status: 'ready_for_interview',
    });
    expect(started.readyForInterviewAt).toEqual(
      new Date('2026-12-07T10:00:00Z'),
    );
    expect(await service.list(ME, { state: 'in_interview' })).toHaveLength(1);
    // Starting twice changes nothing.
    expect(
      (await service.startInterview(ME, idea.id)).readyForInterviewAt,
    ).toEqual(new Date('2026-12-07T10:00:00Z'));
  });

  it('answers the pre-HP10 queries and actions an older admin build sends', async () => {
    const { service } = setup();
    const { idea } = await service.capture(ME, { words: WORDS });
    // kind=note lists the Not started ideas (what notes were); kind=idea lists every idea.
    expect(await service.list(ME, { kind: 'note' })).toHaveLength(1);
    expect(await service.list(ME, { kind: 'idea' })).toHaveLength(1);
    await service.startInterview(ME, idea.id);
    expect(await service.list(ME, { kind: 'note' })).toHaveLength(0);
    // "Keep as a note" puts an idea in interview back to Not started; "Make it an idea" changes nothing.
    expect(await service.keepAsNote(ME, idea.id)).toMatchObject({
      state: 'not_started',
      readyForInterviewAt: null,
    });
    expect(await service.makeIdea(ME, idea.id)).toMatchObject({
      state: 'not_started',
    });
  });

  describe("the first reply in a Not started note's chat (chunk 10f)", () => {
    it('"go" starts it and adds nothing to the words', async () => {
      const { service } = setup();
      const { idea } = await service.capture(ME, { words: WORDS });
      const out = await service.startFromChat(ME, idea.id, ' Go! ');
      expect(out.idea).toMatchObject({ state: 'in_interview', words: WORDS });
      expect(out.pickedType).toBeNull();
    });

    it('adds anything else they say to the words, so research reads it', async () => {
      const { service } = setup();
      const { idea } = await service.capture(ME, { words: WORDS });
      const out = await service.startFromChat(
        ME,
        idea.id,
        'Mostly the KHPT trainers, monthly.',
      );
      expect(out.idea.words).toBe(
        `${WORDS}\n\nMostly the KHPT trainers, monthly.`,
      );
      expect(out.idea.state).toBe('in_interview');
    });

    it('picks the likely type when it has none, and says which', async () => {
      const { service, store, understander } = setup();
      const { idea } = await service.capture(ME, { words: WORDS });
      await store.update(idea.id, { typeId: null });
      understander.understand.mockClear();
      const out = await service.startFromChat(ME, idea.id, 'go');
      expect(understander.understand).toHaveBeenCalledTimes(1);
      expect(out.pickedType).toBe(out.idea.type?.name);
      expect(out.idea.type).not.toBeNull();
    });

    it('keeps a type it already has, and refuses a closed note', async () => {
      const { service, store, understander } = setup();
      const { idea } = await service.capture(ME, { words: WORDS });
      understander.understand.mockClear();
      expect(
        (await service.startFromChat(ME, idea.id, 'go')).pickedType,
      ).toBeNull();
      expect(understander.understand).not.toHaveBeenCalled();
      const second = await service.capture(ME, { words: WORDS });
      await store.update(second.idea.id, { state: 'closed' });
      await expect(
        service.startFromChat(ME, second.idea.id, 'go'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  it('never starts an interview on a closed idea', async () => {
    const { service, store } = setup();
    const { idea } = await service.capture(ME, { words: WORDS });
    await store.update(idea.id, { state: 'closed' });
    await expect(service.startInterview(ME, idea.id)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(await service.keepAsNote(ME, idea.id)).toMatchObject({
      state: 'closed',
    });
    expect(await service.list(ME, { state: 'closed' })).toHaveLength(1);
  });

  it('closes an idea in interview with no Opportunity, withdrawing its waiting cards (hub-fixes 12-10)', async () => {
    const { service, store } = setup();
    const { idea } = await service.capture(ME, { words: WORDS });
    await store.update(idea.id, { state: 'in_interview' });
    store.waitingCards.set(idea.id, 2);
    expect(await service.close(ME, idea.id)).toMatchObject({ state: 'closed' });
    expect(store.waitingCards.get(idea.id)).toBe(0);
    // Closing again is a no-op.
    expect(await service.close(ME, idea.id)).toMatchObject({ state: 'closed' });
  });

  it('refuses to close an Opportunity, or someone else’s idea', async () => {
    const { service, store } = setup();
    const { idea } = await service.capture(ME, { words: WORDS });
    await store.update(idea.id, { state: 'in_interview' });
    store.opportunityIdeas.add(idea.id);
    await expect(service.close(ME, idea.id)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.close(ME + 1, idea.id)).rejects.toBeDefined();
    expect((await store.find(idea.id))?.state).toBe('in_interview');
  });

  it('edits the title, type and area, and refuses a type not in Settings', async () => {
    const { service } = setup();
    const { idea } = await service.capture(ME, { words: WORDS });
    expect(
      await service.edit(ME, idea.id, {
        title: ' Funder exports ',
        typeId: TYPES[1].id,
        area: null,
      }),
    ).toMatchObject({ title: 'Funder exports', type: TYPES[1], area: null });
    await expect(
      service.edit(ME, idea.id, {
        typeId: '33333333-3333-4333-8333-333333333333',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.edit(ME, idea.id, { title: '  ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("never shows or changes someone else's capture", async () => {
    const { service, store } = setup();
    const theirs = await store.insert({
      words: 'their words',
      source: 'typed',
      title: 'theirs',
      ownerUserId: SOMEONE_ELSE,
    });
    const before = JSON.stringify(store.rows);
    for (const call of [
      () => service.detail(ME, theirs.id),
      () => service.edit(ME, theirs.id, { title: 'mine now' }),
      () => service.keepAsNote(ME, theirs.id),
      () => service.makeIdea(ME, theirs.id),
      () => service.startInterview(ME, theirs.id),
      () => service.link(ME, theirs.id, theirs.id),
      () => service.unlink(ME, theirs.id, theirs.id),
    ]) {
      await expect(call()).rejects.toBeInstanceOf(NotFoundException);
    }
    expect(JSON.stringify(store.rows)).toBe(before);
    expect(await service.list(ME, {})).toEqual([]);
    await expect(
      service.list(ME, { state: 'everything' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
