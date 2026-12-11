import { BadRequestException, NotFoundException } from '@nestjs/common';
import { OpportunityChatService } from '../opportunity-chat/opportunity-chat.service';
import { readSuggestion } from '../opportunity-chat/opportunity-chat.rules';
import type {
  ChatTurnRow,
  OpportunityChatStorePort,
} from '../opportunity-chat/opportunity-chat.store';
import { withReview } from '../prd-document/prd-document.rules';

const IDEA = '00000000-0000-4000-8000-000000000001';
const OWNER = 1;
const OTHER = 2;
const SECTIONS = [
  { key: 'users', heading: 'Users and context', markdown: 'Trainers.' },
  { key: 'scope', heading: 'Scope', markdown: '- One cohort view' },
];

describe('readSuggestion (revamp R9)', () => {
  it('keeps a change to a known section, and nothing else', () => {
    const ok = JSON.stringify({
      changes: true,
      reply: 'That changes who it is for.',
      section: 'users',
      markdown: 'Trainers and supervisors.',
      also: 'Also affects Scope: add supervisors.',
    });
    expect(readSuggestion(ok, SECTIONS)).toEqual({
      reply: 'That changes who it is for.',
      section: 'users',
      markdown: 'Trainers and supervisors.',
      also: 'Also affects Scope: add supervisors.',
    });
    expect(readSuggestion('{"changes": false}', SECTIONS)).toBeNull();
    expect(readSuggestion('not json', SECTIONS)).toBeNull();
    const unknown = ok.replace('"users"', '"pricing"');
    expect(readSuggestion(unknown, SECTIONS)).toBeNull();
    const same = ok.replace('Trainers and supervisors.', 'Trainers.');
    expect(readSuggestion(same, SECTIONS)).toBeNull();
  });
});

describe('withReview on a suggestion from the chat (revamp R9)', () => {
  const body = {
    content: { users: { text: 'Trainers.' } },
    proposals: {
      users: {
        content: { text: 'Trainers.' },
        sources: [],
        at: 'now',
        markdown: 'Trainers and supervisors.',
        from: 'chat',
        by: { userId: OWNER, name: 'Asha' },
      },
    },
  } as never;
  it('taking it makes it the section edit, credited to who told the Hub', () => {
    const out = withReview(body, 'users' as never, 'hub')!;
    expect(out.edits?.users).toMatchObject({
      markdown: 'Trainers and supervisors.',
      userId: OWNER,
      name: 'Asha',
    });
    expect(out.proposals).toEqual({});
    expect(out.content).toEqual({ users: { text: 'Trainers.' } });
  });
  it('rejecting it leaves the section as it was', () => {
    const out = withReview(body, 'users' as never, 'mine')!;
    expect(out.edits).toBeUndefined();
    expect(out.proposals).toEqual({});
  });
});

const world = (opts: { mayEdit: boolean; state?: string }) => {
  const turns: ChatTurnRow[] = [];
  let n = 0;
  const store: OpportunityChatStorePort = {
    idea: async () => ({
      id: IDEA,
      state: opts.state ?? 'opportunity',
      ownerUserId: OWNER,
      archivedAt: null,
    }),
    userName: async (id) => `User ${id}`,
    turns: async () => turns,
    insert: async (t) => {
      const id = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
      turns.push({
        ...t,
        id,
        userName: `User ${t.userId}`,
        status: 'working',
        answer: null,
        citations: null,
        suggestion: null,
        createdAt: new Date(),
      });
      return id;
    },
    answer: async (id, out) => {
      const row = turns.find((x) => x.id === id)!;
      Object.assign(row, {
        status: out.status,
        answer: out.text,
        citations: out.citations,
        suggestion: out.suggestion,
      });
    },
    reapWorking: async () => undefined,
  };
  const proposals: Record<string, { turnId?: string }> = {};
  const prd = {
    forChat: jest.fn(async (_u: number, code: string) => {
      if (code !== 'OPP-0001') throw new NotFoundException();
      return {
        ideaId: IDEA,
        code,
        title: 'Trainers see who has not started',
        mayEdit: opts.mayEdit,
        version: 4,
        content: { users: { text: 'Trainers.' } },
        proposals,
        edits: {},
        sections: SECTIONS,
      };
    }),
    suggestFromChat: jest.fn(async (input: { key: string; turnId: string }) => {
      proposals[input.key] = { turnId: input.turnId };
      return true;
    }),
  };
  const hub = {
    askAbout: jest.fn(async () => ({
      runId: '00000000-0000-4000-8000-0000000000ff',
      status: 'finished',
      text: 'It is in To build.',
      citations: [],
    })),
  };
  const suggester = {
    suggest: jest.fn(async (input: { message: string }) =>
      input.message.toLowerCase().includes('supervisors')
        ? {
            reply: 'That changes who it is for.',
            section: 'users',
            markdown: 'Trainers and supervisors.',
            also: null,
          }
        : null,
    ),
  };
  const service = new OpportunityChatService(
    store,
    prd as never,
    hub,
    suggester,
  );
  const settle = () => Promise.all([...service.running]);
  return { service, store, prd, hub, suggester, settle };
};

describe('OpportunityChatService (revamp R9)', () => {
  it('from an editor, a change becomes a suggested edit waiting on the PRD', async () => {
    const w = world({ mayEdit: true });
    await w.service.say(OWNER, 'OPP-0001', 'Supervisors need this too.');
    await w.settle();
    expect(w.prd.suggestFromChat).toHaveBeenCalledWith(
      expect.objectContaining({
        ideaId: IDEA,
        version: 4,
        key: 'users',
        markdown: 'Trainers and supervisors.',
        by: { userId: OWNER, name: `User ${OWNER}` },
        currentContent: { text: 'Trainers.' },
      }),
    );
    expect(w.hub.askAbout).not.toHaveBeenCalled();
    const view = await w.service.list(OWNER, 'OPP-0001');
    expect(view.canEdit).toBe(true);
    expect(view.turns[0]).toMatchObject({
      status: 'answered',
      answer: 'That changes who it is for.',
      suggestion: {
        section: 'users',
        heading: 'Users and context',
        version: 4,
        state: 'waiting',
      },
    });
  });

  it('a question gets the Hub answer', async () => {
    const w = world({ mayEdit: true });
    await w.service.say(OWNER, 'OPP-0001', 'Where is this now?');
    await w.settle();
    expect(w.hub.askAbout).toHaveBeenCalledWith(
      OWNER,
      expect.stringContaining('OPP-0001'),
    );
    expect((await w.service.list(OWNER, 'OPP-0001')).turns[0]).toMatchObject({
      status: 'answered',
      answer: 'It is in To build.',
      suggestion: null,
    });
  });

  it('someone who may not edit the PRD only gets answers', async () => {
    const w = world({ mayEdit: false });
    await w.service.say(OTHER, 'OPP-0001', 'Supervisors need this too.');
    await w.settle();
    expect(w.suggester.suggest).not.toHaveBeenCalled();
    expect(w.prd.suggestFromChat).not.toHaveBeenCalled();
    expect(w.hub.askAbout).toHaveBeenCalled();
  });

  it('refuses empty words, and an idea someone may not read', async () => {
    const w = world({ mayEdit: true });
    await expect(w.service.say(OWNER, 'OPP-0001', '  ')).rejects.toThrow(
      BadRequestException,
    );
    const closed = world({ mayEdit: false, state: 'not_started' });
    await expect(closed.service.list(OTHER, 'OPP-0001')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('a failed Hub run shows as failed', async () => {
    const w = world({ mayEdit: false });
    w.hub.askAbout.mockRejectedValueOnce(new Error('down'));
    await w.service.say(OTHER, 'OPP-0001', 'Where is this now?');
    await w.settle();
    expect((await w.service.list(OTHER, 'OPP-0001')).turns[0].status).toBe(
      'failed',
    );
  });
});
