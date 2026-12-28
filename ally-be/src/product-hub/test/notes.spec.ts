import {
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as fs from 'fs';
import * as path from 'path';
import { FeatureToggleGuard } from 'src/auth/guards/feature-toggle.guard';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { UserRole } from 'src/common/constants/user.constants';
import { ProductHubNotesController } from '../controller/product-hub-notes.controller';
import { NotesService } from '../notes/notes.service';
import { NOTE_LIMITS, noteTitle } from '../notes/notes.rules';
import { FakeNotesStore } from './notes.fake';

const AUTHOR = 1;
const OTHER = 2;
const OUTSIDER = 3;

function setup() {
  const store = new FakeNotesStore({ [AUTHOR]: 'Gopi' });
  const toggles = {
    hasToggle: jest.fn(async (u: number) => u !== OUTSIDER),
  };
  return { store, notes: new NotesService(store, toggles as never) };
}

describe('notes (12-15)', () => {
  it('saves the words as they are: a person wrote it, who, how it came in, and when', async () => {
    const t = setup();
    const note = await t.notes.save(AUTHOR, {
      words: '  Trainers want to replay just the upset part  ',
      input: 'spoken',
    });
    expect(note).toMatchObject({
      body: 'Trainers want to replay just the upset part',
      source: 'person',
      input: 'spoken',
      authorName: 'Gopi',
      withdrawnAt: null,
    });
    expect(note.createdAt).toBeInstanceOf(Date);
    expect(t.store.rows).toHaveLength(1);
    expect(t.store.rows[0]).toMatchObject({
      source: 'person',
      authorUserId: AUTHOR,
    });
    // Anything but 'spoken' is typed; a person's note is always source 'person'.
    await expect(
      t.notes.save(AUTHOR, { words: 'x', input: 'pm_agent' }),
    ).resolves.toMatchObject({ source: 'person', input: 'typed' });
  });

  it('refuses blank words, and anyone without PRODUCT_HUB', async () => {
    const t = setup();
    await expect(t.notes.save(AUTHOR, { words: '   ' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      t.notes.save(OUTSIDER, { words: 'hello' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(t.notes.mine(OUTSIDER)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(t.store.rows).toHaveLength(0);
  });

  it('tells what happened to it; the reason goes only to its author and the owners (12-24)', async () => {
    const t = setup();
    const OWNER = 4;
    const note = await t.notes.save(AUTHOR, { words: 'A thought' });
    const at = new Date(Date.UTC(2026, 11, 16));
    t.store.settings = {
      hubAgent: { enabled: true, dailyNotes: true },
      ownerIds: [OWNER],
    };
    t.store.drafts = [
      {
        noteId: note.id,
        draftId: 'd1',
        title: 'A proposal',
        state: 'rejected',
        createdAt: at,
        updatedAt: at,
        withOwnerAt: at,
        sources: 2,
        decidedAt: at,
        decidedByName: 'Sandeep',
        feedback: 'Not now',
      } as never,
    ];
    const last = async (u: number) =>
      (await t.notes.get(u, note.id)).journey.steps.slice(-1)[0];
    await expect(last(AUTHOR)).resolves.toMatchObject({ reason: 'Not now' });
    await expect(last(OWNER)).resolves.toMatchObject({ reason: 'Not now' });
    await expect(last(OTHER)).resolves.toMatchObject({
      kind: 'declined',
      reason: null,
    });
    const feed = await t.notes.feed(OTHER, {});
    expect(feed.items[0].status).toBe('declined');
    expect(JSON.stringify(feed)).not.toContain('Not now');
    expect((await t.notes.get(OTHER, note.id)).journey.reads).toBe('daily');
  });

  it('opens read-only for anyone with the Hub, and says whose it is', async () => {
    const t = setup();
    const note = await t.notes.save(AUTHOR, { words: 'A thought' });
    await expect(t.notes.get(AUTHOR, note.id)).resolves.toMatchObject({
      body: 'A thought',
      mine: true,
    });
    await expect(t.notes.get(OTHER, note.id)).resolves.toMatchObject({
      body: 'A thought',
      authorName: 'Gopi',
      mine: false,
    });
    await expect(t.notes.get(OUTSIDER, note.id)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('a withdrawn note opens for its author only, and the PM Agent’s for nobody', async () => {
    const t = setup();
    const note = await t.notes.save(AUTHOR, { words: 'Posted by mistake' });
    await t.notes.withdraw(AUTHOR, note.id);
    await expect(t.notes.get(AUTHOR, note.id)).resolves.toBeDefined();
    await expect(t.notes.get(OTHER, note.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    const agent = await t.store.insert({
      source: 'pm_agent',
      authorUserId: null,
      body: 'A finding',
      input: 'typed',
    });
    await expect(t.notes.get(AUTHOR, agent.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('withdraw hides it from Recent and never changes its words; only its author may', async () => {
    const t = setup();
    const note = await t.notes.save(AUTHOR, { words: 'Posted by mistake' });
    await expect(t.notes.withdraw(OTHER, note.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    const at = new Date(Date.UTC(2026, 11, 15, 12));
    const out = await t.notes.withdraw(AUTHOR, note.id, at);
    expect(out).toMatchObject({ body: 'Posted by mistake', withdrawnAt: at });
    expect(await t.notes.mine(AUTHOR)).toEqual([]);
    // Withdrawing again is harmless, and the author can still open it, marked withdrawn.
    await expect(t.notes.withdraw(AUTHOR, note.id)).resolves.toMatchObject({
      withdrawnAt: at,
    });
    expect(t.store.rows[0].body).toBe('Posted by mistake');
  });

  it('lists my notes newest first, titled by their first words', async () => {
    const t = setup();
    await t.notes.save(AUTHOR, { words: 'First' });
    await t.notes.save(OTHER, { words: 'Not mine' });
    await t.notes.save(AUTHOR, { words: 'Second' });
    expect((await t.notes.mine(AUTHOR)).map((n) => n.title)).toEqual([
      'Second',
      'First',
    ]);
    expect(noteTitle('word '.repeat(40)).endsWith('…')).toBe(true);
  });

  it('the feed holds everyone’s notes and finished interviews, newest first', async () => {
    const t = setup();
    await t.notes.save(AUTHOR, { words: 'First' });
    const gone = await t.notes.save(AUTHOR, { words: 'Withdrawn' });
    await t.notes.withdraw(AUTHOR, gone.id);
    await t.store.insert({
      source: 'pm_agent',
      authorUserId: null,
      body: 'A finding',
      input: 'typed',
    });
    await t.notes.save(OTHER, { words: 'Second' });
    t.store.interviews.push({
      kind: 'interview',
      id: '00000000-0000-4000-9000-000000000001',
      authorUserId: OTHER,
      authorName: null,
      body: 'Interviewed',
      input: 'typed',
      at: new Date(Date.UTC(2026, 11, 16)),
    });
    const feed = await t.notes.feed(AUTHOR);
    expect(feed.items.map((i) => [i.kind, i.body, i.mine])).toEqual([
      ['interview', 'Interviewed', false],
      ['note', 'Second', false],
      ['note', 'First', true],
    ]);
    expect(feed.people).toEqual([
      { userId: AUTHOR, name: 'Gopi', count: 1 },
      { userId: OTHER, name: null, count: 2 },
    ]);
    expect(feed.next).toBeNull();
    // One person's: the filter's names and counts stay everyone's.
    const mine = await t.notes.feed(OTHER, { author: AUTHOR });
    expect(mine.items.map((i) => i.body)).toEqual(['First']);
    expect(mine.people).toHaveLength(2);
    await expect(t.notes.feed(OUTSIDER)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('searches, filters and pages the whole feed, dating an old Roadmap idea by its writing (12-28)', async () => {
    const t = setup();
    for (let i = 0; i < 7; i += 1)
      await t.notes.save(OTHER, { words: `Note ${i}` });
    const old = await t.notes.save(AUTHOR, {
      words: 'Printed reports\n\nOne page.',
    });
    const row = t.store.rows.find((r) => r.id === old.id)!;
    row.writtenAt = new Date(Date.UTC(2026, 9, 1));
    row.oldRoadmapCode = 'OPP-0701';

    const first = await t.notes.feed(AUTHOR, { limit: 5 });
    expect(first.items).toHaveLength(5);
    expect([first.total, first.oldRoadmap]).toEqual([8, 1]);
    const rest = await t.notes.feed(AUTHOR, { limit: 10, offset: 5 });
    expect(rest.items.map((i) => i.oldRoadmapCode)).toEqual([
      null,
      null,
      'OPP-0701',
    ]);
    expect(rest.items[2].at).toEqual(row.writtenAt);

    const found = await t.notes.feed(OTHER, { q: ' opp-0701 ' });
    expect(found.items.map((i) => i.id)).toEqual([old.id]);
    expect(found.total).toBe(1);
    expect((await t.notes.feed(AUTHOR, { mine: true })).total).toBe(1);
    expect((await t.notes.feed(OTHER, { oldRoadmap: true })).total).toBe(1);
    expect((await t.notes.feed(OTHER, { sort: 'oldest' })).items[0].id).toBe(
      old.id,
    );

    // Not something they wrote here: never in their Recent chats. Its page has its own date.
    expect(await t.notes.mine(AUTHOR)).toEqual([]);
    expect(await t.notes.get(OTHER, old.id)).toMatchObject({
      title: 'Printed reports',
      createdAt: row.writtenAt,
      oldRoadmapCode: 'OPP-0701',
    });
  });

  it('pages the feed without skipping or repeating notes posted in the same millisecond', async () => {
    const t = setup();
    t.store.at = new Date(Date.UTC(2026, 11, 15, 10));
    const total = NOTE_LIMITS.FEED_PAGE + 5;
    for (let i = 0; i < total; i += 1)
      await t.notes.save(AUTHOR, { words: `Note ${i}` });
    const first = await t.notes.feed(AUTHOR);
    expect(first.items).toHaveLength(NOTE_LIMITS.FEED_PAGE);
    const second = await t.notes.feed(AUTHOR, first.next ?? {});
    expect(second.items).toHaveLength(5);
    expect(second.next).toBeNull();
    const ids = [...first.items, ...second.items].map((i) => i.id);
    expect(new Set(ids).size).toBe(total);
  });

  it('gives the batch packer notes since a time, oldest first, withdrawn left out', async () => {
    const t = setup();
    const a = await t.notes.save(AUTHOR, { words: 'One' });
    const b = await t.notes.save(OTHER, { words: 'Two' });
    const c = await t.notes.save(AUTHOR, { words: 'Three' });
    await t.notes.withdraw(AUTHOR, c.id);
    const page = await t.notes.batch({ at: a.createdAt });
    expect(page.notes).toEqual([
      {
        id: a.id,
        source: 'person',
        unread: true,
        authorUserId: AUTHOR,
        authorName: 'Gopi',
        body: 'One',
        createdAt: a.createdAt,
      },
      expect.objectContaining({ id: b.id, authorUserId: OTHER, body: 'Two' }),
    ]);
    expect(page.next).toBeNull();
    expect((await t.notes.batch({ at: b.createdAt })).notes).toHaveLength(1);
  });

  it('pages the batch by (time, id): same-millisecond notes are never skipped or read twice', async () => {
    const t = setup();
    t.store.at = new Date(Date.UTC(2026, 11, 15, 10));
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      ids.push((await t.notes.save(AUTHOR, { words: `Note ${i}` })).id);
    }
    const seen: string[] = [];
    let cursor: { at: Date; id?: string } | null = {
      at: new Date(Date.UTC(2026, 11, 15)),
    };
    let pages = 0;
    while (cursor) {
      const page = await t.notes.batch(cursor, 2);
      seen.push(...page.notes.map((n) => n.id));
      cursor = page.next;
      pages += 1;
    }
    expect(seen).toEqual(ids);
    expect(pages).toBe(3);
  });

  it('carries a later PM Agent note, which has no person as author', async () => {
    const t = setup();
    await t.store.insert({
      source: 'pm_agent',
      authorUserId: null,
      body: 'Three sites drop off at the debrief step',
      input: 'typed',
    });
    const page = await t.notes.batch({ at: new Date(0) });
    expect(page.notes).toEqual([
      expect.objectContaining({ source: 'pm_agent', authorUserId: null }),
    ]);
  });

  it('has no way to edit a note: no service method, no route, no store write but withdraw', () => {
    const methods = Object.getOwnPropertyNames(NotesService.prototype);
    expect(methods.filter((m) => /update|edit|change|patch/i.test(m))).toEqual(
      [],
    );
    const routes = Object.getOwnPropertyNames(
      ProductHubNotesController.prototype,
    ).filter((m) => m !== 'constructor');
    // 12-28: move makes an Opportunity from an old idea; the note's words stay.
    expect(routes.sort()).toEqual(['feed', 'mine', 'move', 'note', 'withdraw']);
    const store = fs.readFileSync(
      path.join(__dirname, '..', 'notes', 'notes.store.ts'),
      'utf8',
    );
    const updates = store.match(/UPDATE "product_hub_notes" SET [^\n]+/g) ?? [];
    // The agent's read stamp (12-22) and the author's withdraw: nothing touches a note's words.
    expect(updates).toEqual([
      'UPDATE "product_hub_notes" SET "readByAgentAt" = $2',
      'UPDATE "product_hub_notes" SET "withdrawnAt" = $3',
    ]);
  });
});

describe('notes with the toggle off', () => {
  function guardFor(rows: Record<string, boolean>, role: UserRole) {
    const toggles = new FeatureToggleService(
      {
        findByUserId: jest.fn(async () =>
          Object.entries(rows).map(([featureKey, enabled]) => ({
            featureKey,
            enabled,
          })),
        ),
      } as never,
      {
        get: jest.fn(async () => null),
        set: jest.fn(async () => undefined),
      } as never,
      { isRestricted: jest.fn(async () => false) } as never,
      { getUserRoles: jest.fn(async () => [role]) } as never,
    );
    return new FeatureToggleGuard(
      new Reflector(),
      toggles,
      { isEnabledForTenant: jest.fn(async () => false) } as never,
      {} as never,
      { getUserPermissions: jest.fn(async () => []) } as never,
    );
  }
  const context = (handler: string): ExecutionContext =>
    ({
      getHandler: () =>
        (
          ProductHubNotesController.prototype as unknown as Record<
            string,
            unknown
          >
        )[handler],
      getClass: () => ProductHubNotesController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { id: 10, tenantId: 'tenant-1' } }),
      }),
    }) as unknown as ExecutionContext;

  it('every notes route refuses without PRODUCT_HUB, admins included, and opens with it alone', async () => {
    for (const route of ['feed', 'mine', 'move', 'note', 'withdraw']) {
      for (const role of [
        UserRole.SUPER_DUPER_ADMIN,
        UserRole.PLATFORM_ADMIN,
        UserRole.SUPER_ADMIN,
      ]) {
        await expect(
          guardFor(
            {
              [FeatureToggleKey.PRODUCT_HUB]: false,
              [FeatureToggleKey.PRODUCT_ROADMAP]: true,
              [FeatureToggleKey.PRODUCT_HUB_SETTINGS]: true,
            },
            role,
          ).canActivate(context(route)),
        ).rejects.toBeInstanceOf(ForbiddenException);
      }
      await expect(
        guardFor(
          { [FeatureToggleKey.PRODUCT_HUB]: true },
          UserRole.PLATFORM_ADMIN,
        ).canActivate(context(route)),
      ).resolves.toBe(true);
    }
  });

  it('the migration is additive: one new Hub table, no existing table altered or dropped', () => {
    const dir = path.join(__dirname, '..', '..', 'database', 'migrations');
    const file = fs
      .readdirSync(dir)
      .find((f) => f.endsWith('-CreateProductHubNotes.ts'))!;
    const up = fs
      .readFileSync(path.join(dir, file), 'utf8')
      .split('public async down')[0];
    expect(up).toContain('CREATE TABLE IF NOT EXISTS "product_hub_notes"');
    // (`ON DELETE CASCADE` on the new FK is fine; a statement that changes data or tables is not.)
    expect(up).not.toMatch(
      /ALTER TABLE|DROP (TABLE|COLUMN|INDEX)|UPDATE "|DELETE FROM/,
    );
  });

  it('cannot be withdrawn once the agent has read it, and the feed says so', async () => {
    const t = setup();
    const note = await t.notes.save(AUTHOR, {
      words: 'Trainers cannot tell who is stuck',
    });
    const before = await t.notes.feed(AUTHOR);
    expect(before.items.find((x) => x.id === note.id)?.canWithdraw).toBe(true);
    await t.notes.markReadByAgent([note.id]);
    const after = await t.notes.feed(AUTHOR);
    expect(after.items.find((x) => x.id === note.id)?.canWithdraw).toBe(false);
    await expect(t.notes.withdraw(AUTHOR, note.id)).rejects.toThrow(
      /already read/,
    );
  });
});
