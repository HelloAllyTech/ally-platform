import { NoteMoveService } from '../notes/note-move.service';
import type { MovedItem } from '../notes/note-move.store';
import { noteJourney } from '../notes/note-journey.rules';
import { FakeNotesStore } from './notes.fake';

const OWNER = 1;
const OTHER = 2;
const LEAD = 3;
const item: MovedItem = {
  code: 'OPP-0001',
  title: 'Printed reports',
  words: 'Printed reports',
  prd: {},
  writtenAt: new Date(),
};

async function setup(over: { hub?: boolean; item?: MovedItem | null } = {}) {
  const notes = new FakeNotesStore();
  notes.hubSettings = async () => ({ hubAgent: null, ownerIds: [OWNER] });
  const note = await notes.insert({
    source: 'person',
    authorUserId: OTHER,
    body: 'Printed reports',
    input: 'typed',
  });
  notes.rows[0].oldRoadmapCode = 'OPP-0001';
  const store = {
    item: jest.fn(async () => (over.item === undefined ? item : over.item)),
    move: jest.fn(
      async (): Promise<{
        code: string;
        ideaId: string;
        opportunityId: string;
      } | null> => ({ code: 'OPP-0001', ideaId: 'i', opportunityId: 'o' }),
    ),
  };
  const service = new NoteMoveService(
    notes,
    store,
    { mayLead: async (id: number) => id === LEAD } as never,
    { hasToggle: async () => over.hub ?? true } as never,
  );
  return { notes, note, store, service };
}

describe('Move to Roadmap (12-28)', () => {
  it('lets a product owner move an old idea and name who leads it', async () => {
    const t = await setup();
    expect(await t.service.move(OWNER, t.note.id, LEAD)).toEqual({
      code: 'OPP-0001',
    });
    expect(t.store.move).toHaveBeenCalledWith({
      noteId: t.note.id,
      item,
      by: OWNER,
      leaderUserId: LEAD,
    });
  });

  it('refuses everyone else on the server, its own writer included', async () => {
    const t = await setup();
    await expect(t.service.move(OTHER, t.note.id, LEAD)).rejects.toThrow(
      'Forbidden',
    );
    const off = await setup({ hub: false });
    await expect(off.service.move(OWNER, off.note.id, LEAD)).rejects.toThrow(
      'Forbidden',
    );
    expect(t.store.item).not.toHaveBeenCalled();
  });

  it('refuses a new note, a leader who cannot lead, a bug or a gone item, and a second move', async () => {
    const t = await setup();
    await expect(t.service.move(OWNER, t.note.id, OTHER)).rejects.toThrow(
      "can't lead",
    );
    t.store.move.mockResolvedValueOnce(null);
    await expect(t.service.move(OWNER, t.note.id, LEAD)).rejects.toThrow(
      'already on the Roadmap',
    );
    t.notes.rows[0].oldRoadmapCode = null;
    await expect(t.service.move(OWNER, t.note.id, LEAD)).rejects.toThrow(
      'Only an idea from the old Roadmap',
    );
    const gone = await setup({ item: null });
    await expect(gone.service.move(OWNER, gone.note.id, LEAD)).rejects.toThrow(
      "isn't an idea",
    );
  });

  it('shows the move, and what came of it, in the note’s history', () => {
    const at = (d: number) => new Date(Date.UTC(2026, 11, d));
    const j = noteJourney(
      { createdAt: at(1), readByAgentAt: null },
      [],
      [],
      { seesReason: false, opensDraft: false },
      null,
      {
        noteId: 'n',
        at: at(2),
        byName: 'Asha',
        code: 'OPP-0001',
        leaderName: 'Ravi',
        stageOverride: 'building',
        stageOverrideAt: at(3),
        releasedAt: null,
        notPursuingAt: null,
        archivedAt: null,
      },
    );
    expect(j.status).toBe('building');
    expect(j.steps).toEqual([
      { kind: 'posted', at: at(1) },
      { kind: 'moved', at: at(2), by: 'Asha', code: 'OPP-0001' },
      { kind: 'building', at: at(3), leader: 'Ravi' },
    ]);
  });
});
