import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DraftNotesService } from '../draft-notes/draft-notes.service';
import { canReadIdea, hubQuestion } from '../draft-notes/draft-notes.rules';
import type {
  DraftNoteRow,
  DraftNotesStorePort,
  NewDraftNote,
} from '../draft-notes/draft-notes.store';

const IDEA = '00000000-0000-4000-8000-000000000001';
const PIECE = '00000000-0000-4000-8000-0000000000p1'.replace('p', 'a');
const OWNER = 1;
const OTHER = 2;

const world = (state = 'in_interview') => {
  const notes: DraftNoteRow[] = [];
  let n = 0;
  const store: DraftNotesStorePort = {
    idea: async (id) =>
      id === IDEA
        ? {
            id,
            title: 'Trainers see who has not started',
            state,
            ownerUserId: OWNER,
            archivedAt: null,
          }
        : null,
    pieceName: async () => 'Problem',
    notes: async () => notes,
    note: async (id) => notes.find((x) => x.id === id) ?? null,
    insert: async (x: NewDraftNote) => {
      const id = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
      notes.push({
        ...x,
        id,
        userName: `User ${x.userId}`,
        hubAnswer: null,
        hubCitations: null,
        resolvedAt: null,
        resolvedBy: null,
        createdAt: new Date(),
      });
      return id;
    },
    answer: async (id, out) => {
      const row = notes.find((x) => x.id === id);
      if (row && row.hubStatus === 'working')
        Object.assign(row, {
          hubStatus: out.status,
          hubAnswer: out.text,
          hubCitations: out.citations,
        });
    },
    reapWorking: async () => undefined,
    resolve: async (id, userId) => {
      const row = notes.find((x) => x.id === id);
      if (!row || row.resolvedAt) return false;
      Object.assign(row, { resolvedAt: new Date(), resolvedBy: userId });
      return true;
    },
  };
  const asked: string[] = [];
  const hub = {
    askAbout: jest.fn(async (_u: number, words: string) => {
      asked.push(words);
      return {
        runId: 'r1',
        status: 'finished',
        text: 'Most trainers message on WhatsApp.',
        citations: [],
      };
    }),
  };
  return { notes, asked, hub, service: new DraftNotesService(store, hub) };
};

const flush = () => new Promise((r) => setImmediate(r));

describe('draft PRD margin notes (revamp R6)', () => {
  it('anyone with the Hub reads an idea In interview or an Opportunity; Not started and closed stay the owner’s', () => {
    const idea = (state: string) => ({
      ownerUserId: OWNER,
      state,
      archivedAt: null,
    });
    expect(canReadIdea(idea('in_interview'), OTHER)).toBe(true);
    expect(canReadIdea(idea('opportunity'), OTHER)).toBe(true);
    expect(canReadIdea(idea('not_started'), OTHER)).toBe(false);
    expect(canReadIdea(idea('closed'), OTHER)).toBe(false);
    expect(canReadIdea(idea('not_started'), OWNER)).toBe(true);
    expect(
      canReadIdea({ ...idea('in_interview'), archivedAt: new Date() }, OTHER),
    ).toBe(false);
  });

  it('asking the Hub saves the question at once, then answers it with where the text sits', async () => {
    const t = world();
    let release = () => undefined as void;
    const gate = new Promise<void>((r) => (release = r));
    const answer = t.hub.askAbout.getMockImplementation()!;
    t.hub.askAbout.mockImplementationOnce(async (u: number, w: string) => {
      await gate;
      return answer(u, w);
    });
    await t.service.add(OTHER, IDEA, {
      kind: 'hub',
      body: 'Do they use WhatsApp?',
      quote: ' message them\n one by one ',
      pieceId: PIECE,
    });
    expect(t.notes[0]).toMatchObject({
      kind: 'hub',
      quote: 'message them one by one',
      hubStatus: 'working',
      userId: OTHER,
    });
    release();
    await flush();
    await flush();
    expect(t.asked[0]).toBe(
      hubQuestion({
        title: 'Trainers see who has not started',
        ideaId: IDEA,
        section: 'Problem',
        quote: 'message them one by one',
        body: 'Do they use WhatsApp?',
      }),
    );
    expect(t.asked[0]).toContain('section "Problem"');
    const { notes } = await t.service.list(OTHER, IDEA);
    expect(notes[0].hub).toEqual({
      status: 'answered',
      answer: 'Most trainers message on WhatsApp.',
      citations: [],
    });
  });

  it('a failed Hub run shows as failed, never working forever', async () => {
    const t = world();
    t.hub.askAbout.mockRejectedValueOnce(new Error('down'));
    await t.service.add(OWNER, IDEA, { kind: 'hub', body: 'Why?' });
    await flush();
    expect(t.notes[0].hubStatus).toBe('failed');
  });

  it('a comment is for people: the Hub never answers it; replies thread under it', async () => {
    const t = world();
    const { id } = await t.service.add(OTHER, IDEA, {
      kind: 'comment',
      body: 'Kriti’s team added cohort filters.',
      quote: 'no filter',
    });
    await t.service.reply(OWNER, IDEA, id, 'Checking.');
    await flush();
    expect(t.hub.askAbout).not.toHaveBeenCalled();
    const { notes } = await t.service.list(OWNER, IDEA);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({
      kind: 'comment',
      hub: null,
      canResolve: true,
    });
    expect(notes[0].replies.map((r) => r.body)).toEqual(['Checking.']);
  });

  it('its author or the idea’s owner resolves a thread; others cannot', async () => {
    const t = world();
    const { id } = await t.service.add(OWNER, IDEA, {
      kind: 'comment',
      body: 'Mine',
    });
    await expect(t.service.resolve(OTHER, IDEA, id)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect((await t.service.list(OTHER, IDEA)).notes[0].canResolve).toBe(false);
    await t.service.resolve(OWNER, IDEA, id);
    expect(
      (await t.service.list(OWNER, IDEA)).notes[0].resolvedAt,
    ).toBeInstanceOf(Date);
  });

  it('refuses an empty note, an unknown kind, and a Not started idea that is someone else’s', async () => {
    const t = world();
    await expect(
      t.service.add(OTHER, IDEA, { kind: 'comment', body: '  ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      t.service.add(OTHER, IDEA, { kind: 'shout', body: 'x' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    const hidden = world('not_started');
    await expect(hidden.service.list(OTHER, IDEA)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      hidden.service.add(OTHER, IDEA, { kind: 'comment', body: 'x' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
