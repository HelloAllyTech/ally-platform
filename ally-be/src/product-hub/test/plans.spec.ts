import * as fs from 'fs';
import * as path from 'path';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { CAPTURE_LIMITS } from '../capture/capture.constants';
import { NotesService } from '../notes/notes.service';
import { noteInput } from '../notes/notes.rules';
import { PlanImportService } from '../plans/plan-import.service';
import type { PlanImportStorePort } from '../plans/plan-import.store';
import type { PlanFile, PlanSourcePort } from '../plans/plan-source';
import {
  PLAN_LIMITS,
  isPlanPath,
  parsePlan,
  planNoteBody,
  planPathOf,
  planRef,
} from '../plans/plans.rules';
import { FakeNotesStore } from './notes.fake';

const GOPI = 1;
const NO_HUB = 2;
const OWNER = 3;

const PLAN = `---
title: Trainers see who is stuck
author: Gopi@HelloAlly.ai
saved: 2026-12-23
---

## Summary

Trainers cannot tell which learner is stuck until the weekly call.
The plan: a "stuck" mark on the cohort list.

## Plan

1. Find where the cohort list is built.
2. Add the mark.
`;

describe('plan files (12-23)', () => {
  it('reads the title, the author and the Summary section, and nothing of the plan itself', () => {
    const out = parsePlan(PLAN, 'plans/2026-12-23-stuck.md');
    expect(out).toEqual({
      ok: true,
      plan: {
        title: 'Trainers see who is stuck',
        authorEmail: 'gopi@helloally.ai',
        summary:
          'Trainers cannot tell which learner is stuck until the weekly call.\nThe plan: a "stuck" mark on the cohort list.',
      },
    });
    if (!out.ok) throw new Error('unreachable');
    const body = planNoteBody(out.plan);
    expect(
      body.startsWith('Trainers see who is stuck\n\nTrainers cannot'),
    ).toBe(true);
    expect(body).not.toContain('Find where the cohort list');
  });

  it('falls back for a file written by hand: first heading or file name, and the start of the plan', () => {
    const byHand = `---\nauthor: gopi@helloally.ai\n---\n# Faster first run\n\nSetup takes too long.\n`;
    expect(parsePlan(byHand, 'plans/x.md')).toMatchObject({
      ok: true,
      plan: { title: 'Faster first run' },
    });
    const bare = `---\nauthor: "gopi@helloally.ai"\n---\nSetup takes too long.\n`;
    expect(parsePlan(bare, 'plans/2026-12-23-faster-first_run.md')).toEqual({
      ok: true,
      plan: {
        title: 'faster first run',
        authorEmail: 'gopi@helloally.ai',
        summary: 'Setup takes too long.',
      },
    });
  });

  it('says why a file cannot be copied in', () => {
    expect(parsePlan('# Just a plan\n\nwords', 'plans/a.md')).toEqual({
      ok: false,
      problem: 'It has no header naming its author.',
    });
    expect(parsePlan('---\ntitle: T\n---\nwords', 'plans/a.md')).toEqual({
      ok: false,
      problem: 'It has no header naming its author.',
    });
    expect(parsePlan('---\nauthor: Gopi\n---\nwords', 'plans/a.md')).toEqual({
      ok: false,
      problem: 'Its author is not an email address.',
    });
    expect(
      parsePlan('---\nauthor: g@helloally.ai\n---\n\n', 'plans/a.md'),
    ).toEqual({
      ok: false,
      problem: 'It has no words to copy.',
      authorEmail: 'g@helloally.ai',
    });
  });

  it('cuts a summary longer than a note, and says so', () => {
    const long = planNoteBody({
      title: 'T',
      authorEmail: 'g@helloally.ai',
      summary: 'word '.repeat(2000),
    });
    expect(long.length).toBeLessThanOrEqual(CAPTURE_LIMITS.WORDS_MAX);
    expect(long.endsWith('…')).toBe(true);
  });

  it('knows a plan file from anything else on the branch', () => {
    expect(isPlanPath('plans/2026-12-23-stuck.md')).toBe(true);
    expect(isPlanPath('plans/2026/12/stuck.md')).toBe(true);
    for (const no of [
      'README.md',
      'plans/README.md',
      'plans/2026/readme.md',
      'plans/.gitkeep',
      'plans/notes.txt',
      'plans/../CHANGELOG.md',
      'plans/has space.md',
      'elsewhere/plan.md',
      `plans/${'x'.repeat(PLAN_LIMITS.REF_MAX)}.md`,
    ])
      expect(isPlanPath(no)).toBe(false);
    expect(planPathOf(planRef('plans/a.md'))).toBe('plans/a.md');
    expect(planPathOf('pm_card:7')).toBeNull();
    expect(planPathOf(null)).toBeNull();
  });
});

/** The plans branch, in memory. */
class FakeSource implements PlanSourcePort {
  files = new Map<string, { sha: string; text: string; size?: number }>();
  token = true;
  reads: string[] = [];
  list = jest.fn(async (): Promise<PlanFile[] | null> => {
    if (!this.token) return null;
    return [...this.files.entries()]
      .map(([p, f]) => ({ path: p, sha: f.sha, size: f.size ?? f.text.length }))
      .sort((a, b) => a.path.localeCompare(b.path));
  });
  async read(file: PlanFile) {
    this.reads.push(file.path);
    return this.files.get(file.path)!.text;
  }
}

function setup() {
  const source = new FakeSource();
  const notes = new FakeNotesStore({ [GOPI]: 'Gopi' });
  const emails: Record<string, number[]> = {
    'gopi@helloally.ai': [GOPI],
    'nohub@helloally.ai': [NO_HUB],
  };
  const told: { userId: number; text: string }[] = [];
  const store: PlanImportStorePort = {
    ownerIds: async () => [NO_HUB, OWNER],
    tellLeftOut: async (userId, text) => {
      if (told.some((x) => x.text === text)) return false;
      told.push({ userId, text });
      return true;
    },
    imported: async (refs) =>
      new Set(
        notes.rows
          .map((r) => r.sourceRef)
          .filter((r): r is string => !!r && refs.includes(r)),
      ),
    usersByEmail: async (email) => emails[email.toLowerCase()] ?? [],
    insert: async (row) => {
      if (notes.rows.some((r) => r.sourceRef === row.sourceRef)) return false;
      const note = await notes.insert({
        source: 'person',
        authorUserId: row.authorUserId,
        body: row.body,
        input: 'plan',
      });
      notes.rows.find((r) => r.id === note.id)!.sourceRef = row.sourceRef;
      return true;
    },
  };
  const toggles = {
    hasToggle: jest.fn(
      async (u: number, key: string) =>
        u !== NO_HUB && key === FeatureToggleKey.PRODUCT_HUB,
    ),
  };
  return {
    source,
    notes,
    told,
    store,
    plans: new PlanImportService(source, store, toggles as never),
    service: new NotesService(notes, toggles as never),
  };
}

describe('saved plans copied in as notes (12-23)', () => {
  it("copies a new plan in once, as its author's note marked as a plan", async () => {
    const t = setup();
    t.source.files.set('plans/2026-12-23-stuck.md', { sha: 'a1', text: PLAN });
    await expect(t.plans.importNew()).resolves.toEqual({
      copied: 1,
      skipped: [],
    });
    expect(t.notes.rows).toHaveLength(1);
    expect(t.notes.rows[0]).toMatchObject({
      source: 'person',
      authorUserId: GOPI,
      input: 'plan',
      sourceRef: 'plan:plans/2026-12-23-stuck.md',
    });
    // The next tick finds nothing new, and does not fetch the file again.
    await expect(t.plans.importNew()).resolves.toEqual({
      copied: 0,
      skipped: [],
    });
    expect(t.source.reads).toEqual(['plans/2026-12-23-stuck.md']);
    expect(t.notes.rows).toHaveLength(1);
  });

  it('is a note in every other way: the feed, its page with the plan file, the batch read, withdraw', async () => {
    const t = setup();
    t.source.files.set('plans/2026-12-23-stuck.md', { sha: 'a1', text: PLAN });
    await t.plans.importNew();
    const feed = await t.service.feed(GOPI);
    expect(feed.items).toHaveLength(1);
    expect(feed.items[0]).toMatchObject({
      kind: 'note',
      input: 'plan',
      mine: true,
      canWithdraw: true,
    });
    const page = await t.service.get(GOPI, feed.items[0].id);
    expect(page).toMatchObject({
      title: 'Trainers see who is stuck',
      input: 'plan',
      planPath: 'plans/2026-12-23-stuck.md',
    });
    const batch = await t.service.batch({ at: new Date(0) });
    expect(batch.notes).toEqual([
      expect.objectContaining({ source: 'person', plan: true }),
    ]);
    // Withdrawn before the agent read it: hidden, and never copied in a second time.
    await t.service.withdraw(GOPI, page.id);
    await expect(t.plans.importNew()).resolves.toMatchObject({ copied: 0 });
    expect((await t.service.feed(GOPI)).items).toEqual([]);
  });

  it('a note written in Home is never a plan, whatever the composer sends', async () => {
    const t = setup();
    expect(noteInput('plan')).toBe('typed');
    const note = await t.service.save(GOPI, { words: 'hello', input: 'plan' });
    expect(note).toMatchObject({ input: 'typed', planPath: null });
    expect(
      (await t.service.batch({ at: new Date(0) })).notes[0].plan,
    ).toBeUndefined();
  });

  it('leaves out a plan it cannot copy, says why, and reads it again only when it changes', async () => {
    const t = setup();
    const by = (email: string) => PLAN.replace('Gopi@HelloAlly.ai', email);
    t.source.files.set('plans/a-stranger.md', {
      sha: 's1',
      text: by('stranger@example.com'),
    });
    t.source.files.set('plans/b-no-hub.md', {
      sha: 'n1',
      text: by('nohub@helloally.ai'),
    });
    t.source.files.set('plans/c-no-header.md', { sha: 'h1', text: '# Plan' });
    t.source.files.set('plans/d-huge.md', {
      sha: 'g1',
      text: PLAN,
      size: PLAN_LIMITS.FILE_MAX_BYTES + 1,
    });
    const out = await t.plans.importNew();
    expect(out.copied).toBe(0);
    expect(out.skipped).toEqual([
      {
        path: 'plans/a-stranger.md',
        reason: 'Its author is not someone who can open the Product Hub.',
      },
      {
        path: 'plans/b-no-hub.md',
        reason: 'Its author is not someone who can open the Product Hub.',
      },
      {
        path: 'plans/c-no-header.md',
        reason: 'It has no header naming its author.',
      },
      { path: 'plans/d-huge.md', reason: 'It is too large to be a plan.' },
    ]);
    expect(t.notes.rows).toEqual([]);
    // Unchanged files are not fetched again…
    t.source.reads = [];
    await expect(t.plans.importNew()).resolves.toEqual({
      copied: 0,
      skipped: [],
    });
    expect(t.source.reads).toEqual([]);
    // …and a corrected one is copied in.
    t.source.files.set('plans/c-no-header.md', { sha: 'h2', text: PLAN });
    await expect(t.plans.importNew()).resolves.toMatchObject({ copied: 1 });
  });

  it('tells the author, or else a product owner who can open the Hub, once (12-25)', async () => {
    const t = setup();
    t.source.files.set('plans/2026-12-20-no-words.md', {
      sha: 'w1',
      text: '---\ntitle: T\nauthor: gopi@helloally.ai\n---\n',
    });
    t.source.files.set('plans/2026-12-21-by-a-stranger.md', {
      sha: 's1',
      text: PLAN.replace('Gopi@HelloAlly.ai', 'stranger@example.com'),
    });
    await t.plans.importNew();
    const expected = [
      {
        userId: GOPI,
        text: 'A plan saved from Claude Code wasn\'t added to the Hub: "no words". It has no words to copy.',
      },
      {
        userId: OWNER,
        text: 'A plan saved from Claude Code wasn\'t added to the Hub: "by a stranger". Its author is not someone who can open the Product Hub.',
      },
    ];
    expect(t.told).toEqual(expected);
    // A restart forgets which files were left out; nobody is told again.
    await new PlanImportService(t.source, t.store, {
      hasToggle: async () => true,
    } as never).importNew();
    expect(t.told).toEqual(expected);
  });

  it('copies at most a batch a tick, oldest file name first; the rest wait', async () => {
    const t = setup();
    const n = PLAN_LIMITS.IMPORT_BATCH + 3;
    for (let i = 0; i < n; i += 1)
      t.source.files.set(`plans/2026-12-${String(i).padStart(2, '0')}-p.md`, {
        sha: `s${i}`,
        text: PLAN,
      });
    await expect(t.plans.importNew()).resolves.toMatchObject({
      copied: PLAN_LIMITS.IMPORT_BATCH,
    });
    await expect(t.plans.importNew()).resolves.toMatchObject({ copied: 3 });
    expect(t.notes.rows).toHaveLength(n);
  });

  it('does nothing without a token for the private repository, or before anyone saved a plan', async () => {
    const t = setup();
    await expect(t.plans.importNew()).resolves.toEqual({
      copied: 0,
      skipped: [],
    });
    t.source.token = false;
    t.source.files.set('plans/a.md', { sha: 'a', text: PLAN });
    await expect(t.plans.importNew()).resolves.toEqual({
      copied: 0,
      skipped: [],
    });
    expect(t.notes.rows).toEqual([]);
  });

  it('the migration only widens how a note came in: no table, column or data is changed', () => {
    const dir = path.join(__dirname, '..', '..', 'database', 'migrations');
    const file = fs
      .readdirSync(dir)
      .find((f) => f.endsWith('-AddProductHubPlanNotes.ts'))!;
    const up = fs
      .readFileSync(path.join(dir, file), 'utf8')
      .split('public async down')[0];
    expect(up).toContain(`CHECK ("input" IN ('typed', 'spoken', 'plan'))`);
    expect(up).not.toMatch(
      /CREATE TABLE|DROP (TABLE|COLUMN|INDEX)|ADD COLUMN|UPDATE "|DELETE FROM/,
    );
    expect(up.match(/ALTER TABLE "(\w+)"/g)).toEqual([
      'ALTER TABLE "product_hub_notes"',
      'ALTER TABLE "product_hub_notes"',
    ]);
  });
});
