import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { buildSources, passedOut } from '../interview/interview.rules';
import type { QuestionRow } from '../interview/interview.store';
import { PieceStateService } from '../pieces/piece-state.service';
import { PASS_LIMITS } from '../needs-you/needs-you.constants';
import {
  addWorkingDays,
  chainLength,
  chainPeople,
  countsFor,
  creditLine,
  istDay,
  passDecision,
  reminderDue,
  sendBackTarget,
  whyYou,
  type MoveFacts,
} from '../needs-you/needs-you.rules';
import { NeedsYouRemindersService } from '../needs-you/needs-you-reminders.service';
import { NeedsYouService, withLeader } from '../needs-you/needs-you.service';
import type {
  HeldCard,
  MoveRow,
  NeedsYouStorePort,
  NewNotification,
  NotificationRow,
} from '../needs-you/needs-you.store';
import {
  FakeJudge,
  IDEA,
  ME,
  MemoryStore,
  OTHER,
  testJobs,
  World,
} from './piece-world';

const THIRD = 11;
const FOURTH = 12;
const OUTSIDER = 13; // in the pickers, without PRODUCT_HUB
const STRANGER = 99; // not in the pickers

const move = (
  kind: MoveFacts['kind'],
  fromUserId: number | null,
  toUserId: number | null,
  note: string | null = null,
): MoveFacts => ({ kind, fromUserId, toUserId, note, createdAt: new Date() });

describe('Passing questions and Needs you (chunk 07)', () => {
  describe('rules', () => {
    const eligible = new Set([ME, OTHER, THIRD, FOURTH]);

    it('lets the owner pass the card waiting on them, and only the holder pass it on', () => {
      const asked = { status: 'asked', holderUserId: null };
      expect(
        passDecision({
          card: asked,
          actorId: ME,
          ownerId: ME,
          toUserId: OTHER,
          eligible,
          moves: [],
        }),
      ).toEqual({ ok: true, kind: 'pass' });
      // Someone else can't pass the owner's waiting card.
      expect(
        passDecision({
          card: asked,
          actorId: OTHER,
          ownerId: ME,
          toUserId: THIRD,
          eligible,
          moves: [],
        }).ok,
      ).toBe(false);
      const held = { status: 'passed', holderUserId: OTHER };
      expect(
        passDecision({
          card: held,
          actorId: OTHER,
          ownerId: ME,
          toUserId: THIRD,
          eligible,
          moves: [move('pass', ME, OTHER)],
        }),
      ).toEqual({ ok: true, kind: 'pass_on' });
      expect(
        passDecision({
          card: held,
          actorId: THIRD,
          ownerId: ME,
          toUserId: FOURTH,
          eligible,
          moves: [],
        }).ok,
      ).toBe(false);
    });

    it('never passes to yourself, to someone without the Hub, or past the chain limit', () => {
      const held = { status: 'passed', holderUserId: OTHER };
      const base = { card: held, actorId: OTHER, ownerId: ME, eligible };
      expect(passDecision({ ...base, toUserId: OTHER, moves: [] }).ok).toBe(
        false,
      );
      expect(
        passDecision({ ...base, toUserId: OUTSIDER, moves: [] }),
      ).toMatchObject({
        ok: false,
        message: expect.stringContaining("can't be given questions"),
      });
      const long = Array.from({ length: PASS_LIMITS.CHAIN_MAX }, () =>
        move('pass_on', 1, 2),
      );
      expect(passDecision({ ...base, toUserId: THIRD, moves: long }).ok).toBe(
        false,
      );
      expect(chainLength([...long, move('send_back', 2, 1)])).toBe(
        PASS_LIMITS.CHAIN_MAX,
      );
    });

    it('sends a card back to whoever passed it to its holder, and no further than the owner', () => {
      const moves = [move('pass', ME, OTHER), move('pass_on', OTHER, THIRD)];
      expect(sendBackTarget(moves, THIRD)).toBe(OTHER);
      const back = [...moves, move('send_back', THIRD, OTHER, 'not mine')];
      expect(sendBackTarget(back, OTHER)).toBe(ME);
      expect(
        sendBackTarget([...back, move('send_back', OTHER, ME)], ME),
      ).toBeNull();
      expect(chainPeople(back, ME)).toEqual([ME, OTHER, THIRD, OTHER]);
    });

    it('counts an answer only where Settings says that person may answer the check', () => {
      const checks = [
        {
          key: 'who',
          label: 'Who',
          answeredBy: 'idea_owner' as const,
          expertiseTagId: null,
        },
        {
          key: 'ux',
          label: 'UX',
          answeredBy: 'expertise' as const,
          expertiseTagId: 'tag-ux',
        },
        {
          key: 'eng',
          label: 'Eng',
          answeredBy: 'piece_expertise' as const,
          expertiseTagId: null,
        },
      ];
      expect(countsFor(checks, OTHER, ME, [OTHER])).toEqual({
        counts: ['who', 'ux', 'eng'],
        notCounted: [],
      });
      expect(countsFor(checks, ME, ME, [OTHER])).toEqual({
        counts: ['who'],
        notCounted: ['ux', 'eng'],
      });
    });

    it('says why you, from the list in Settings first, then the note, and credits honestly', () => {
      const base = {
        named: false,
        answersFor: null,
        movedOn: false,
        passerName: 'Kriti',
        note: 'You set up completion rules',
        sentBack: false,
        reason: null,
      };
      expect(whyYou({ ...base, answersFor: 'Design doc' })).toBe(
        'You answer questions about the Design doc, and Kriti picked you.',
      );
      expect(whyYou({ ...base, answersFor: 'Design doc', movedOn: true })).toBe(
        'You answer questions about the Design doc, and nobody before you answered.',
      );
      expect(
        whyYou({ ...base, answersFor: 'PRD', named: true, movedOn: true }),
      ).toBe('Settings asks you this one, not the idea owner.');
      expect(whyYou(base)).toBe(
        'Kriti picked you: "You set up completion rules"',
      );
      expect(
        whyYou({
          ...base,
          sentBack: true,
          reason: 'Not my area',
        }),
      ).toBe('Kriti sent it back: "Not my area"');
      expect(
        creditLine({
          name: 'Ankita',
          ownerName: 'Kriti',
          checkLabels: ['What inactive means'],
          counts: 'all',
        }),
      ).toBe('Ankita settled "What inactive means".');
      expect(
        creditLine({
          name: 'Ankita',
          ownerName: 'Kriti',
          checkLabels: ['Who'],
          counts: 'none',
        }),
      ).toBe('Ankita answered "Who"; it counts once Kriti confirms it.');
    });

    it('reminds once, after the working days (weekends skipped) or a short test cadence', () => {
      const fri = new Date('2026-12-04T06:00:00Z'); // Friday, IST
      expect(istDay(addWorkingDays(fri, 1))).toBe('2026-12-07'); // Monday
      const base = { heldSince: fri, remindedAt: null, workingDays: 2 };
      expect(
        reminderDue({ ...base, now: new Date('2026-12-07T07:00:00Z') }),
      ).toBe(false);
      expect(
        reminderDue({ ...base, now: new Date('2026-12-08T06:00:00Z') }),
      ).toBe(true);
      expect(
        reminderDue({
          ...base,
          now: new Date('2026-12-09T06:00:00Z'),
          remindedAt: new Date(),
        }),
      ).toBe(false);
      expect(
        reminderDue({
          ...base,
          now: new Date(fri.getTime() + 3 * 60_000),
          overrideMinutes: 2,
        }),
      ).toBe(true);
    });

    it("names another person's answer for the judge and keeps who answered; passed checks are out", () => {
      const q = (id: string, by: number, status = 'answered'): QuestionRow =>
        ({
          id,
          criterionKeys: ['who_it_affects'],
          text: 'Who?',
          status,
          answer: 'Programme managers',
          createdAt: new Date(),
          answeredAt: new Date(),
          answeredByUserId: by,
          answeredByName: by === OTHER ? 'Priya' : 'Me',
        }) as QuestionRow;
      const sources = buildSources({
        idea: { id: IDEA, title: 't', words: 'w' },
        linked: [],
        questions: [q('a', ME), q('b', OTHER)],
        research: [],
        ownerUserId: ME,
      });
      expect(sources.find((s) => s.id === 'answer:a')).toMatchObject({
        label: expect.stringMatching(/^Your words, .*: your answer to "Who\?"/),
      });
      expect(sources.find((s) => s.id === 'answer:a')).not.toHaveProperty(
        'answeredByUserId',
      );
      expect(sources.find((s) => s.id === 'answer:b')).toMatchObject({
        label: 'Priya\'s answer to "Who?"',
        answeredByUserId: OTHER,
      });
      expect(passedOut([q('c', ME, 'passed'), q('d', ME, 'answered')])).toEqual(
        ['who_it_affects'],
      );
    });
  });

  describe('the judge path keeps the Settings rule (CHUNK-05-NOTES item 4)', () => {
    it('records an answer with counts=false from someone not listed for the piece, true from someone who is', async () => {
      const w = new World();
      w.ideas.set(IDEA, {
        id: IDEA,
        ownerUserId: ME,
        state: 'in_interview',
        typeId: 't-feature',
      });
      w.criteria.push({
        ...w.criteria[0],
        key: 'tagged_check',
        answeredBy: 'expertise',
        expertiseTagId: 'tag-ux',
      });
      w.jobs = testJobs({
        answers_opportunity_case: [{ kind: 'person', userId: OTHER }],
      });
      const pieces = new PieceStateService(new MemoryStore(w), new FakeJudge());
      await pieces.pin(ME, IDEA);
      const piece = w.ideaPieces.find((p) => p.pieceId === 'p-case')!;
      const answer = 'Programme managers who send reports to funders.';
      const sources = [
        {
          id: 'answer:x',
          kind: 'answer' as const,
          label: "Priya's answer",
          text: answer,
          answeredByUserId: OTHER,
        },
        {
          id: 'answer:z',
          kind: 'answer' as const,
          label: "Someone else's answer",
          text: answer,
          answeredByUserId: 99,
        },
        {
          id: 'answer:y',
          kind: 'answer' as const,
          label: "Owner's answer",
          text: answer,
        },
      ];
      const verdict = (criterion: string, source: string) => ({
        criterion,
        verdict: 'met' as const,
        evidence: [{ source, quote: answer }],
        reason: 'said so',
      });
      await pieces.recordJudgeResult(
        IDEA,
        piece.id,
        piece.criteriaSetId,
        sources,
        {
          model: 'fake-critic',
          verdicts: [
            verdict('who_it_affects', 'answer:z'),
            verdict('tagged_check', 'answer:x'),
            verdict('nice_to_have', 'answer:y'),
          ],
        },
      );
      const byKey = (k: string) =>
        w.evidence.find((e) => e.criterionKey === k)!;
      expect(byKey('who_it_affects').counts).toBe(false);
      expect(byKey('tagged_check').counts).toBe(true);
      expect(byKey('nice_to_have').counts).toBe(true);
    });
  });

  describe('NeedsYouService', () => {
    let w: World;
    let store: MemoryNeedsYouStore;
    let service: NeedsYouService;
    let toggleOn: Set<number>;
    let continued: { ownerUserId: number; ideaId: string; trigger: string }[];

    beforeEach(async () => {
      w = new World();
      w.ideas.set(IDEA, {
        id: IDEA,
        ownerUserId: ME,
        state: 'in_interview',
        typeId: 't-feature',
      });
      const pieces = new PieceStateService(new MemoryStore(w), new FakeJudge());
      await pieces.pin(ME, IDEA);
      const piece = w.ideaPieces.find((p) => p.pieceId === 'p-case')!;
      store = new MemoryNeedsYouStore();
      store.addCard({
        id: 'q-1',
        ideaPieceId: piece.id,
        criterionKeys: ['who_it_affects'],
      });
      toggleOn = new Set([ME, OTHER, THIRD, FOURTH]);
      continued = [];
      service = new NeedsYouService(
        store,
        { questions: async () => store.cards.map((c) => ({ ...c })) } as never,
        {
          continueFor: async (
            ownerUserId: number,
            ideaId: string,
            trigger: string,
          ) => {
            continued.push({ ownerUserId, ideaId, trigger });
          },
        } as never,
        pieces,
        {
          hasToggle: jest.fn(async (u: number) => toggleOn.has(u)),
          listEnabledHolderIds: jest.fn(async () => [...toggleOn, OUTSIDER]),
        } as never,
        {
          peopleOptions: jest.fn(async () =>
            [ME, OTHER, THIRD, FOURTH, OUTSIDER].map((userId) => ({
              userId,
              name: `P${userId}`,
            })),
          ),
        } as never,
      );
    });

    describe('an update names its Opportunity', () => {
      const chooseLeader = (opportunityId: string | null, text: string) =>
        store.notify({
          userId: OTHER,
          kind: 'choose_leader',
          ideaId: IDEA,
          questionId: null,
          actorUserId: null,
          opportunityId,
          text,
        });

      it('by its own column, so two Opportunities from one idea give two codes', async () => {
        // One idea becoming two Opportunities is not possible today (the idea's unique key);
        // the fake sets that aside to prove Needs you never looks an Opportunity up by its idea.
        store.oppCodes.set('opp-a', 'OPP-0142');
        store.oppCodes.set('opp-b', 'OPP-0150');
        await chooseLeader(
          'opp-a',
          'OPP-0142 "Quiz scores" needs a leader. You choose it.',
        );
        await chooseLeader(
          'opp-b',
          'OPP-0150 "Quiz scores" needs a leader. You choose it.',
        );
        const { updates } = await service.list(OTHER);
        expect(
          updates.map((u) => [u.ideaId, u.opportunityId, u.opportunityCode]),
        ).toEqual([
          [IDEA, 'opp-b', 'OPP-0150'],
          [IDEA, 'opp-a', 'OPP-0142'],
        ]);
      });

      it('reads the code from the text for an update written before the column', async () => {
        await chooseLeader(
          null,
          'OPP-0099 "About OPP-0001" needs a leader. You choose it.',
        );
        await store.notify({
          userId: OTHER,
          kind: 'opportunity',
          ideaId: IDEA,
          questionId: null,
          actorUserId: null,
          text: 'Your idea "Fix OPP-0007" is an Opportunity: OPP-0101.',
        });
        await store.notify({
          userId: OTHER,
          kind: 'reminder',
          ideaId: IDEA,
          questionId: null,
          actorUserId: null,
          text: 'OPP-0005 is not an Opportunity update.',
        });
        const { updates } = await service.list(OTHER);
        expect(
          updates.map((u) => [u.kind, u.opportunityId, u.opportunityCode]),
        ).toEqual([
          ['reminder', null, null],
          ['opportunity', null, 'OPP-0101'],
          ['choose_leader', null, 'OPP-0099'],
        ]);
      });
    });

    describe('a leader choice that waits on me (audit #1)', () => {
      const feedItem = (
        code: string,
        youChoose: boolean,
        becameAt: string,
      ) => ({
        code,
        ideaId: `idea-${code}`,
        title: `Title ${code}`,
        youChoose,
        becameAt: new Date(becameAt),
      });
      const withFeed = (items: ReturnType<typeof feedItem>[]) =>
        new NeedsYouService(
          store,
          { questions: async () => [] } as never,
          { continueFor: async () => undefined } as never,
          {} as never,
          {
            hasToggle: jest.fn(async (u: number) => toggleOn.has(u)),
          } as never,
          {} as never,
          undefined,
          { feed: jest.fn(async () => ({ items })) } as never,
        );

      it('is listed and counted by the same rule as the Roadmap list, with no update written', async () => {
        const s = withFeed([
          feedItem('OPP-0002', true, '2026-12-09T10:00:00Z'),
          feedItem('OPP-0003', false, '2026-12-08T10:00:00Z'),
          feedItem('OPP-0001', true, '2026-12-08T09:00:00Z'),
        ]);
        const list = await s.list(ME);
        expect(list.updates).toEqual([]);
        expect(list.leaderDecisions.map((d) => d.code)).toEqual([
          'OPP-0001',
          'OPP-0002',
        ]);
        expect(list.leaderDecisions[0].text).toBe(
          'OPP-0001 "Title OPP-0001" needs a leader. You choose it.',
        );
        expect(await s.count(ME)).toEqual({ count: 2 });
      });

      it('adds nothing once nothing waits on me', async () => {
        const s = withFeed([feedItem('OPP-0003', false, '2026-12-08')]);
        expect((await s.list(ME)).leaderDecisions).toEqual([]);
        expect(await s.count(ME)).toEqual({ count: 0 });
      });
    });

    it('refuses everyone without the toggle, even on a direct call', async () => {
      toggleOn.delete(OTHER);
      await expect(service.list(OTHER)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(
        service.pass(OTHER, 'q-1', THIRD, null),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('passes a card: the holder sees it in Needs you, the owner never does, and the interview carries on', async () => {
      await service.pass(
        ME,
        'q-1',
        OTHER,
        'You talk to programme managers most',
      );
      const card = store.cards[0];
      expect(card).toMatchObject({ status: 'passed', holderUserId: OTHER });
      expect(store.moveRows.map((m) => m.kind)).toEqual(['pass']);
      expect(continued).toEqual([
        { ownerUserId: ME, ideaId: IDEA, trigger: 'pass' },
      ]);

      const mine = await service.list(OTHER);
      expect(mine.items).toHaveLength(1);
      expect(mine.items[0]).toMatchObject({
        id: 'q-1',
        whyYou: 'P7 picked you: "You talk to programme managers most"',
        // Opportunity case checks are answered by the idea's owner: an honest credit line.
        counts: 'none',
        credit: 'P8 answered "who it affects"; it counts once P7 confirms it.',
        sendBackTo: { userId: ME },
      });
      expect(
        mine.items[0].piece?.checks.find((c) => c.key === 'who_it_affects')
          ?.yours,
      ).toBe(true);
      expect(mine.updates[0]).toMatchObject({
        kind: 'passed_to_you',
        unread: true,
      });
      // A question about your own idea lives in its conversation, not in your Needs you.
      expect((await service.list(ME)).items).toEqual([]);
      expect(await service.count(OTHER)).toEqual({ count: 1 });
    });

    it('offers everyone in the pickers, Hub on or not, and never the person passing', async () => {
      const { people } = await service.people(ME, 'q-1');
      expect(people.map((p) => p.userId).sort((a, b) => a - b)).toEqual([
        OTHER,
        THIRD,
        FOURTH,
        OUTSIDER,
      ]);
    });

    it('a chain: passed on, sent back to the passer, then answered; the owner is credited', async () => {
      await service.pass(ME, 'q-1', OTHER, null);
      await service.pass(
        OTHER,
        'q-1',
        THIRD,
        'Priya knows the block schedules',
      );
      expect(store.cards[0].holderUserId).toBe(THIRD);
      expect((await service.list(OTHER)).items).toEqual([]);
      await service.sendBack(THIRD, 'q-1', 'Not my area any more');
      expect(store.cards[0].holderUserId).toBe(OTHER);
      const back = await service.list(OTHER);
      expect(back.items[0]).toMatchObject({
        sentBack: true,
        whyYou: 'P11 sent it back: "Not my area any more"',
      });
      await service.answer(OTHER, 'q-1', 'Programme managers, monthly.');
      expect(store.cards[0]).toMatchObject({
        status: 'answered',
        answeredByUserId: OTHER,
        holderUserId: null,
      });
      expect(store.moveRows.map((m) => m.kind)).toEqual([
        'pass',
        'pass_on',
        'send_back',
        'answered',
      ]);
      expect(continued.slice(-1)[0]).toEqual({
        ownerUserId: ME,
        ideaId: IDEA,
        trigger: 'answer',
      });
      const ownerUpdates = store.notes
        .filter((n) => n.userId === ME)
        .map((n) => n.text);
      expect(ownerUpdates).toContain('P8 passed your question on to P11.');
      expect(ownerUpdates.slice(-1)[0]).toBe(
        'P8 answered "who it affects"; it counts once you confirm it.',
      );
    });

    it('a card sent all the way back lands on the idea page, not Needs you; the owner can pass it again', async () => {
      await service.pass(ME, 'q-1', OTHER, null);
      await service.sendBack(OTHER, 'q-1', null);
      expect(store.cards[0]).toMatchObject({
        status: 'passed',
        holderUserId: ME,
      });
      expect((await service.list(ME)).items).toEqual([]);
      await expect(service.sendBack(ME, 'q-1', null)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await service.pass(ME, 'q-1', THIRD, null);
      expect(store.cards[0].holderUserId).toBe(THIRD);
    });

    it('stops a chain at its limit and refuses moves from anyone but the holder', async () => {
      await service.pass(ME, 'q-1', OTHER, null);
      await expect(
        service.pass(THIRD, 'q-1', FOURTH, null),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.answer(THIRD, 'q-1', 'x')).rejects.toBeInstanceOf(
        ConflictException,
      );
      await service.pass(OTHER, 'q-1', THIRD, null);
      await service.pass(THIRD, 'q-1', FOURTH, null);
      await service.pass(FOURTH, 'q-1', OTHER, null);
      await expect(service.pass(OTHER, 'q-1', THIRD, null)).rejects.toThrow(
        /passed 4 times/,
      );
    });

    it("can't be passed to someone the pickers don't offer, and their Needs you is never written", async () => {
      await expect(
        service.pass(ME, 'q-1', STRANGER, null),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(store.notes.filter((n) => n.userId === STRANGER)).toEqual([]);
    });

    it('can be passed to someone in the pickers before their Hub is on', async () => {
      await service.pass(ME, 'q-1', OUTSIDER, null);
      expect(store.cards[0].holderUserId).toBe(OUTSIDER);
    });

    it('Not sure from the holder goes back to the interview with a note for the owner', async () => {
      await service.pass(ME, 'q-1', OTHER, null);
      await service.notSure(OTHER, 'q-1', 'Ask Sandeep');
      expect(store.cards[0]).toMatchObject({
        status: 'not_sure',
        answer: 'Ask Sandeep',
      });
      expect(store.notes.slice(-1)[0]?.text).toBe(
        'P8 wasn\'t sure about "Who is affected?": "Ask Sandeep"',
      );
    });

    it('passes the last card of a check asked twice as a new card (offered for passing first)', async () => {
      store.cards[0].status = 'not_sure';
      await service.pass(ME, 'q-1', OTHER, null);
      expect(store.cards).toHaveLength(2);
      expect(store.cards[1]).toMatchObject({
        status: 'passed',
        holderUserId: OTHER,
        criterionKeys: ['who_it_affects'],
      });
      // Already out with someone: not twice.
      await expect(service.pass(ME, 'q-1', THIRD, null)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('hides a card that is not yours', async () => {
      await expect(service.people(OTHER, 'q-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('reminders and the daily email', () => {
    let store: MemoryNeedsYouStore;
    let sent: { to: string; subject: string; body: string }[];
    let holders: number[];
    const make = () =>
      new NeedsYouRemindersService(
        store,
        {
          send: async (m: { to: string; subject: string; body: string }) => {
            sent.push(m);
            return true;
          },
          needsYouUrl: () => 'https://admin.example/product-hub/needs-you',
        },
        {
          listEnabledHolderIds: jest.fn(async () => holders),
          hasToggle: jest.fn(async (u: number) => holders.includes(u)),
        } as never,
      );

    beforeEach(() => {
      store = new MemoryNeedsYouStore();
      store.addCard({
        id: 'q-1',
        ideaPieceId: 'ip',
        criterionKeys: ['who_it_affects'],
      });
      Object.assign(store.cards[0], {
        status: 'passed',
        holderUserId: OTHER,
        heldSince: new Date('2026-12-04T05:00:00Z'),
      });
      sent = [];
      holders = [ME, OTHER];
      delete process.env.PRODUCT_HUB_REMINDER_AFTER_MINUTES;
    });
    afterEach(() => delete process.env.PRODUCT_HUB_REMINDER_AFTER_MINUTES);

    it('does nothing at all while nobody holds the toggle', async () => {
      holders = [];
      const spy = jest.spyOn(store, 'unreminded');
      expect(await make().tick(new Date('2026-12-10T06:00:00Z'))).toEqual({
        reminded: 0,
        emailed: 0,
      });
      expect(spy).not.toHaveBeenCalled();
      expect(sent).toEqual([]);
    });

    it('asks the next person listed after the working days, each once, then reminds the last', async () => {
      const LAST = 21;
      holders = [ME, OTHER, LAST];
      // 20 is next, but can't open the Hub.
      store.answerers = [ME, OTHER, 20, LAST];
      store.moveRows.push({
        questionId: 'q-1',
        kind: 'pass',
        fromUserId: ME,
        toUserId: OTHER,
      } as MoveRow);
      const job = make();
      await job.tick(new Date('2026-12-08T04:00:00Z'));
      expect(store.cards[0].holderUserId).toBe(OTHER);
      await job.tick(new Date('2026-12-08T06:00:00Z'));
      expect(store.cards[0].holderUserId).toBe(LAST);
      expect(store.moveRows[store.moveRows.length - 1]).toMatchObject({
        kind: 'pass_on',
        fromUserId: null,
        toUserId: LAST,
      });
      expect(store.notes.map((n) => [n.userId, n.kind])).toEqual([
        [LAST, 'passed_to_you'],
        [OTHER, 'passed_to_you'],
      ]);
      // Nobody is left to ask: it stays, with the one reminder.
      store.cards[0].heldSince = new Date('2026-12-08T06:00:00Z');
      store.cards[0].remindedAt = null;
      const later = await job.tick(new Date('2026-12-11T06:00:00Z'));
      expect(store.cards[0].holderUserId).toBe(LAST);
      expect(later.reminded).toBe(1);
    });

    it('reminds once after the working days, as a Hub update', async () => {
      const job = make();
      expect((await job.tick(new Date('2026-12-07T02:00:00Z'))).reminded).toBe(
        0,
      );
      // Held Friday 10:30 IST: two working days on is Tuesday 10:30 IST.
      expect((await job.tick(new Date('2026-12-08T04:00:00Z'))).reminded).toBe(
        0,
      );
      expect((await job.tick(new Date('2026-12-08T06:00:00Z'))).reminded).toBe(
        1,
      );
      expect((await job.tick(new Date('2026-12-09T06:00:00Z'))).reminded).toBe(
        0,
      );
      expect(store.notes.map((n) => [n.userId, n.kind])).toEqual([
        [OTHER, 'reminder'],
      ]);
    });

    it('fires on a short test cadence', async () => {
      process.env.PRODUCT_HUB_REMINDER_AFTER_MINUTES = '2';
      const at = new Date(store.cards[0].heldSince!.getTime() + 3 * 60_000);
      expect((await make().tick(at)).reminded).toBe(1);
    });

    it('emails each holder once per IST day from 09:00, only when something waits on them', async () => {
      const job = make();
      expect((await job.tick(new Date('2026-12-08T03:00:00Z'))).emailed).toBe(
        0,
      ); // 08:30 IST
      expect((await job.tick(new Date('2026-12-08T04:00:00Z'))).emailed).toBe(
        1,
      ); // 09:30 IST
      expect((await job.tick(new Date('2026-12-08T10:00:00Z'))).emailed).toBe(
        0,
      );
      expect(sent).toHaveLength(1);
      expect(sent[0].to).toBe('p8@example.test');
      expect(sent[0].subject).toBe(
        '1 question is waiting on you in the Product Hub',
      );
      expect(sent[0].body).toContain('"Who is affected?"');
      expect(sent[0].body).toContain(
        'https://admin.example/product-hub/needs-you',
      );
      expect((await job.tick(new Date('2026-12-09T04:00:00Z'))).emailed).toBe(
        1,
      );
    });

    it('lists decision cards agents posted in the daily email, and emails when only they wait', async () => {
      const cards = {
        waiting: jest.fn(async (u: number) =>
          u === ME
            ? [
                {
                  title: 'Ship the new onboarding?',
                  createdAt: new Date('2026-12-07T05:00:00Z'),
                },
              ]
            : [],
        ),
      };
      const job = new NeedsYouRemindersService(
        store,
        {
          send: async (m: { to: string; subject: string; body: string }) => {
            sent.push(m);
            return true;
          },
          needsYouUrl: () => 'https://admin.example/product-hub/needs-you',
        },
        {
          listEnabledHolderIds: jest.fn(async () => holders),
          hasToggle: jest.fn(async (u: number) => holders.includes(u)),
        } as never,
        undefined,
        undefined,
        cards as never,
      );
      await job.tick(new Date('2026-12-08T04:00:00Z'));
      const mine = sent.filter((m) => m.to === 'p7@example.test');
      expect(mine).toHaveLength(1);
      expect(mine[0].subject).toBe(
        '1 decision is waiting on you in the Product Hub',
      );
      expect(mine[0].body).toContain('"Ship the new onboarding?"');
    });

    it('carries each Opportunity update once, in the one daily email (chunk 08)', async () => {
      // ME has no card waiting, only an update: "your idea is an Opportunity".
      await store.notify({
        userId: ME,
        kind: 'opportunity',
        ideaId: 'idea-1',
        questionId: null,
        actorUserId: null,
        text: 'Your idea "Quiz scores" is an Opportunity: OPP-0142. Choose its leader.',
      });
      // A chunk 07 update (a reminder kind) never makes an email by itself.
      await store.notify({
        userId: ME,
        kind: 'answered',
        ideaId: 'idea-1',
        questionId: null,
        actorUserId: OTHER,
        text: 'P8 answered.',
      });
      store.moveRows.push({
        questionId: 'q-1',
        kind: 'pass',
        fromUserId: ME,
        toUserId: OTHER,
      } as MoveRow);
      const job = make();
      await job.tick(new Date('2026-12-08T04:00:00Z'));
      const mine = sent.filter((m) => m.to === 'p7@example.test');
      expect(mine).toHaveLength(1);
      expect(mine[0].subject).toBe('An update from the Product Hub');
      expect(mine[0].body).toContain('OPP-0142. Choose its leader.');
      expect(mine[0].body).not.toContain('P8 answered.');
      expect(mine[0].body).not.toContain('questions only you can answer');
      // The holder's question email is unchanged.
      expect(sent.find((m) => m.to === 'p8@example.test')?.subject).toBe(
        '1 question is waiting on you in the Product Hub',
      );
      // Next day: the update was carried once, so ME gets nothing.
      await job.tick(new Date('2026-12-09T04:00:00Z'));
      expect(sent.filter((m) => m.to === 'p7@example.test')).toHaveLength(1);
    });

    it('reminds the product owner once about an open bet decision and lists it in their email', async () => {
      const bet = {
        id: 'bet-1',
        ideaId: 'idea-1',
        ideaPieceId: 'ip-s',
        runId: null,
        criterionKey: 'names_bet',
        status: 'open',
        deciderUserId: ME,
        reason: 'Funders ask for it every quarter.',
        answerEvidenceIds: [],
        decidedByUserId: null,
        note: null,
        decidedAt: null,
        remindedAt: null as Date | null,
        createdAt: new Date('2026-12-04T05:00:00Z'),
        ideaTitle: 'Quiz scores',
        ideaState: 'in_interview',
        ownerUserId: OTHER,
        ownerName: 'P8',
      };
      const bets = {
        unreminded: async (ids: number[]) =>
          !bet.remindedAt && ids.includes(ME) ? [bet] : [],
        markReminded: async () => {
          if (bet.remindedAt) return false;
          bet.remindedAt = new Date();
          return true;
        },
        heldBy: async (u: number) => (u === ME ? [bet] : []),
      };
      const job = new NeedsYouRemindersService(
        store,
        {
          send: async (m: { to: string; subject: string; body: string }) => {
            sent.push(m);
            return true;
          },
          needsYouUrl: () => 'https://admin.example/product-hub/needs-you',
        },
        {
          listEnabledHolderIds: jest.fn(async () => holders),
          hasToggle: jest.fn(async (u: number) => holders.includes(u)),
        } as never,
        undefined,
        bets as never,
      );
      // Before 09:00 IST on Monday: not due yet (held Friday 10:30 IST).
      await job.tick(new Date('2026-12-07T02:00:00Z'));
      expect(store.notes.filter((n) => n.userId === ME)).toEqual([]);
      await job.tick(new Date('2026-12-08T06:00:00Z'));
      await job.tick(new Date('2026-12-09T06:00:00Z'));
      const mine = store.notes.filter((n) => n.userId === ME);
      expect(mine.map((n) => n.kind)).toEqual(['reminder']);
      expect(mine[0].text).toContain('"Quiz scores"');
      const email = sent.find((m) => m.to === 'p7@example.test')!;
      expect(email.subject).toBe(
        '1 decision is waiting on you in the Product Hub',
      );
      expect(email.body).toContain('"Quiz scores" (P8\'s idea)');
      expect(email.body).toContain('Funders ask for it every quarter.');
    });

    it('never emails someone whose toggle is off, even with a card waiting', async () => {
      holders = [ME];
      await make().tick(new Date('2026-12-08T04:00:00Z'));
      expect(sent).toEqual([]);
      expect(store.notes).toEqual([]);
    });
  });
});

/** The Needs you tables in memory, with the same conditional writes as NeedsYouStore. */
class MemoryNeedsYouStore implements NeedsYouStorePort {
  cards: (HeldCard & {
    answer: string | null;
    answeredByUserId: number | null;
    answeredByName: string | null;
    answeredAt: Date | null;
  })[] = [];
  moveRows: MoveRow[] = [];
  notes: (NewNotification & {
    id: string;
    readAt: Date | null;
    createdAt: Date;
  })[] = [];
  daily = new Set<string>();
  private n = 0;

  addCard(p: { id: string; ideaPieceId: string; criterionKeys: string[] }) {
    this.cards.push({
      ...p,
      ideaId: IDEA,
      text: 'Who is affected?',
      why: 'The case needs it',
      researchNote: null,
      format: 'open',
      options: [],
      status: 'asked',
      holderUserId: null,
      heldSince: null,
      remindedAt: null,
      createdAt: new Date(),
      ownerUserId: ME,
      ownerName: `P${ME}`,
      ideaTitle: 'Quiz scores for funder reports',
      ideaState: 'in_interview',
      answer: null,
      answeredByUserId: null,
      answeredByName: null,
      answeredAt: null,
    });
  }
  async card(id: string) {
    return this.cards.find((c) => c.id === id) ?? null;
  }
  async held(userId: number) {
    return this.cards.filter(
      (c) =>
        c.status === 'passed' &&
        c.holderUserId === userId &&
        c.ownerUserId !== userId,
    );
  }
  async heldCount(userId: number) {
    return (await this.held(userId)).length;
  }
  async moves(ids: string[]) {
    return this.moveRows.filter((m) => ids.includes(m.questionId));
  }
  async passCard(
    id: string,
    from: { status: 'asked' | 'passed'; holderUserId: number | null },
    to: number,
  ) {
    const c = this.cards.find(
      (x) =>
        x.id === id &&
        x.status === from.status &&
        x.holderUserId === from.holderUserId,
    );
    if (!c) return false;
    Object.assign(c, {
      status: 'passed',
      holderUserId: to,
      heldSince: new Date(),
      remindedAt: null,
    });
    return true;
  }
  async insertPassedCopy(fromId: string, to: number) {
    const c = this.cards.find(
      (x) =>
        x.id === fromId &&
        ['answered', 'not_sure', 'skipped'].includes(x.status),
    );
    if (!c) return null;
    const id = `q-copy-${++this.n}`;
    this.cards.push({
      ...c,
      id,
      status: 'passed',
      holderUserId: to,
      heldSince: new Date(),
      answer: null,
      answeredByUserId: null,
    });
    return id;
  }
  async settleHeld(
    id: string,
    holder: number,
    status: 'answered' | 'not_sure' | 'skipped',
    answer: string | null,
  ) {
    const c = this.cards.find(
      (x) => x.id === id && x.status === 'passed' && x.holderUserId === holder,
    );
    if (!c) return false;
    Object.assign(c, {
      status,
      answer,
      answeredByUserId: holder,
      answeredAt: new Date(),
      holderUserId: null,
    });
    return true;
  }
  async insertMove(row: Parameters<NeedsYouStorePort['insertMove']>[0]) {
    this.moveRows.push({ ...row, createdAt: new Date() });
  }
  async notify(row: NewNotification) {
    this.notes.push({
      ...row,
      id: `n-${++this.n}`,
      readAt: null,
      createdAt: new Date(),
    });
  }
  /** Opportunity id → code, as the join on `product_hub_opportunities` reads it. */
  oppCodes = new Map<string, string>();
  private row(x: (typeof this.notes)[number]): NotificationRow {
    const opportunityId = x.opportunityId ?? null;
    return {
      ...x,
      actorName: null,
      opportunityId,
      opportunityCode: opportunityId
        ? (this.oppCodes.get(opportunityId) ?? null)
        : null,
    };
  }
  async updates(userId: number, limit: number): Promise<NotificationRow[]> {
    return this.notes
      .filter((x) => x.userId === userId)
      .reverse()
      .slice(0, limit)
      .map((x) => this.row(x));
  }
  async markRead(userId: number) {
    for (const x of this.notes) if (x.userId === userId) x.readAt = new Date();
  }
  async names(ids: number[]) {
    return new Map(ids.map((id) => [id, `P${id}`] as const));
  }
  async emails(ids: number[]) {
    return new Map(
      ids.map(
        (id) => [id, { email: `p${id}@example.test`, name: `P${id}` }] as const,
      ),
    );
  }
  /** Who Settings lists for the piece. */
  answerers: number[] = [];
  async answererIds() {
    return this.answerers;
  }
  async waiting() {
    return this.cards.filter(
      (c) =>
        c.status === 'passed' &&
        c.holderUserId != null &&
        c.ownerUserId !== c.holderUserId,
    );
  }
  async unreminded(ids: number[]) {
    return this.cards.filter(
      (c) =>
        c.status === 'passed' &&
        !c.remindedAt &&
        c.holderUserId != null &&
        ids.includes(c.holderUserId) &&
        c.ownerUserId !== c.holderUserId,
    );
  }
  async markReminded(id: string, holder: number) {
    const c = this.cards.find(
      (x) => x.id === id && x.holderUserId === holder && !x.remindedAt,
    );
    if (!c) return false;
    c.remindedAt = new Date();
    return true;
  }
  async claimDailyEmail(userId: number, day: string) {
    const k = `${userId}:${day}`;
    if (this.daily.has(k)) return false;
    this.daily.add(k);
    return true;
  }
  async releaseDailyEmail(userId: number, day: string) {
    this.daily.delete(`${userId}:${day}`);
  }
  async reminderWorkingDays() {
    return 2;
  }
  async unemailedUpdates(userId: number, kinds: readonly string[]) {
    return this.notes
      .filter(
        (x) =>
          x.userId === userId &&
          kinds.includes(x.kind) &&
          !x.readAt &&
          !this.emailed.has(x.id),
      )
      .map((x) => this.row(x));
  }
  emailed = new Set<string>();
  async markEmailed(ids: string[]) {
    for (const id of ids) this.emailed.add(id);
  }
}

describe('withLeader: an old "Choose its leader." once a leader is chosen', () => {
  const text =
    'Your idea "Quiz export" is an Opportunity: OPP-0142. Choose its leader.';
  it('says who leads it', () => {
    expect(
      withLeader(
        { kind: 'opportunity', text, leaderUserId: 8, leaderName: 'James' },
        1,
      ),
    ).toBe(
      'Your idea "Quiz export" is an Opportunity: OPP-0142. Led by James.',
    );
    expect(
      withLeader(
        { kind: 'opportunity', text, leaderUserId: 1, leaderName: 'Me' },
        1,
      ),
    ).toBe('Your idea "Quiz export" is an Opportunity: OPP-0142. Led by you.');
  });
  it('leaves it alone while there is no leader, and other updates always', () => {
    expect(
      withLeader({ kind: 'opportunity', text, leaderUserId: null }, 1),
    ).toBe(text);
    expect(withLeader({ kind: 'answered', text, leaderUserId: 8 }, 1)).toBe(
      text,
    );
  });
});
