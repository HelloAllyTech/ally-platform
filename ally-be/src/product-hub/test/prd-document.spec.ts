import { ConflictException, ForbiddenException } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  quotesAnswer,
  type StrategyStatement,
} from '../interview/interview.rules';
import {
  allowedNumbers,
  basisOf,
  betDecisionText,
  changedSince,
  checkViewEvidence,
  hasRawId,
  isFragmentOf,
  labelFor,
  numbersIn,
  prdDocumentMarkdown,
  readWriterOutput,
  sectionStates,
  sectionsToWrite,
  shortBetName,
  sourceOf,
  writerInput,
  type DocAnswer,
  type DocCriterion,
  type DocEvidence,
  type DocPiece,
} from '../prd-document/prd-document.rules';
import { PrdDocumentService } from '../prd-document/prd-document.service';
import type {
  NewPass,
  PassResult,
  PersonVersion,
  PrdDocumentStorePort,
  PrdVersionRow,
} from '../prd-document/prd-document.store';
import type {
  PrdWriterAnswer,
  PrdWriterCall,
  PrdWriterPort,
} from '../prd-document/prd-writer';

const IDEA = '00000000-0000-4000-8000-0000000000aa';
const OWNER = 7;
const PO = 9;
const LEADER = 11;
const OTHER = 12;
const NAMES: Record<number, string> = {
  7: 'Gopikrishnan Sasikumar',
  9: 'Sandeep',
  11: 'Asha Rao',
  12: 'Ravi Kumar',
};
const D9 = '2026-12-09T06:00:00.000Z';
const D10 = '2026-12-10T06:00:00.000Z';

const piece = (agent: string, over: Partial<DocPiece> = {}): DocPiece => ({
  id: `piece-${agent}`,
  pieceKey:
    agent === 'idea'
      ? 'opportunity_case'
      : agent === 'strategy'
        ? 'strategy_fit'
        : 'prd',
  pieceName: agent,
  pieceAgent: agent,
  piecePosition: agent === 'idea' ? 1 : agent === 'strategy' ? 2 : 3,
  criteriaSetId: `set-${agent}`,
  needed: true,
  state: 'locked',
  lockedAt: D9,
  ...over,
});

const criteria: DocCriterion[] = [
  {
    criteriaSetId: 'set-idea',
    key: 'who_it_affects',
    label: 'Names the user group it affects',
    position: 1,
  },
  {
    criteriaSetId: 'set-idea',
    key: 'pain_or_gain',
    label: 'Names a real pain or a real gain',
    position: 2,
  },
  {
    criteriaSetId: 'set-idea',
    key: 'clear_why',
    label: 'Clear about why it matters',
    position: 3,
  },
  {
    criteriaSetId: 'set-strategy',
    key: 'names_bet',
    label: 'Names a strategy bet',
    position: 1,
  },
  {
    criteriaSetId: 'set-prd',
    key: 'independent_evidence',
    label: 'Backed by evidence',
    position: 1,
  },
  {
    criteriaSetId: 'set-prd',
    key: 'user_story',
    label: 'Has a user story',
    position: 2,
  },
];

let n = 0;
const ev = (over: Partial<DocEvidence>): DocEvidence => ({
  id: `ev-${++n}`,
  ideaPieceId: 'piece-idea',
  criterionKey: 'who_it_affects',
  kind: 'answer',
  grade: 'met',
  quote: 'Learners who practise roleplays in Hindi and Tamil.',
  sourceRef: null,
  sourceLabel: null,
  linkedIdeaId: null,
  recordedBy: 'person',
  recordedByUserId: OWNER,
  recordedByName: 'Gopikrishnan Sasikumar',
  counts: true,
  withdrawnAt: null,
  createdAt: D9,
  ...over,
});

const ANALYTICS_REF =
  'analytics:roleplays-by-language/hindi-india /analytics?tab=highlights&sub=curriculum&range=90d 2026-09-10..2026-12-09';

const BET: StrategyStatement = {
  id: 'bet-1',
  section: 'Bets',
  sectionKey: 'bets',
  status: 'decided',
  statement:
    'NGOs bear the ongoing running costs of the software after pilot funding.',
};

describe('PRD document (chunk 10p)', () => {
  describe('source labels: readable, with links, never raw ids', () => {
    it('an analytics ref becomes "Analytics · <metric>, <window>" with its /analytics path', () => {
      const s = sourceOf(
        ev({
          kind: 'source',
          recordedBy: 'judge',
          sourceRef: ANALYTICS_REF,
          sourceLabel: 'Roleplays by language',
        }),
      );
      expect(s.label).toBe('Analytics · Roleplays by language, 90 days');
      expect(s.href).toBe('/analytics?tab=highlights&sub=curriculum&range=90d');
      expect(hasRawId(s.label)).toBe(false);
    });

    it('an owner\'s answer is "<Name>\'s answer, 9 Dec", and "Your answer, 9 Dec" for them', () => {
      const s = sourceOf(ev({}));
      expect(s.label).toBe("Gopikrishnan's answer, 9 Dec");
      expect(labelFor(s, OWNER)).toBe('Your answer, 9 Dec');
      expect(labelFor(s, PO)).toBe("Gopikrishnan's answer, 9 Dec");
    });

    it('the owner\'s own captured words (no person recorded) read "Your words" for them, "<Name>\'s words" for others (hub-fixes 12-10)', () => {
      const owner = { userId: OWNER, name: 'Gopikrishnan Sasikumar' };
      const s = sourceOf(
        ev({
          recordedBy: 'judge',
          recordedByUserId: null,
          recordedByName: null,
          sourceLabel: 'Your words, 9 Dec',
        }),
        owner,
      );
      expect(s.words).toBe(true);
      expect(s.userId).toBe(OWNER);
      expect(labelFor(s, OWNER, owner)).toBe('Your words, 9 Dec');
      expect(labelFor(s, PO, owner)).toBe("Gopikrishnan's words, 9 Dec");
      // A version written before the fix stored it with nobody on it ("Someone's answer").
      const old = sourceOf(
        ev({
          recordedBy: 'judge',
          recordedByUserId: null,
          recordedByName: null,
        }),
      );
      expect(old.label).toBe("Someone's answer, 9 Dec");
      expect(labelFor(old, OWNER, owner)).toBe('Your words, 9 Dec');
      expect(labelFor(old, PO, owner)).toBe("Gopikrishnan's words, 9 Dec");
      // A colleague's answer named in its label stays theirs.
      const theirs = sourceOf(
        ev({
          recordedBy: 'judge',
          recordedByUserId: null,
          recordedByName: null,
          sourceLabel: 'Asha\'s answer to "Who is affected?"',
        }),
        owner,
      );
      expect(theirs.words).toBeUndefined();
      expect(labelFor(theirs, OWNER, owner)).toBe("Asha's answer, 9 Dec");
    });

    it('a strategy element reads as its section; a bet decision as whose decision and when', () => {
      const st = sourceOf(
        ev({
          kind: 'source',
          recordedBy: 'code_check',
          sourceRef: 'strategy_element:9b2c0d2e-0000-4000-8000-000000000001',
          sourceLabel: 'Strategy · Bets (decided)',
        }),
      );
      expect(st.label).toBe('Strategy · Bets (decided)');
      expect(st.href).toBe('/roadmap/strategy');
      const d = sourceOf(
        ev({
          kind: 'source',
          recordedBy: 'code_check',
          sourceRef: 'bet_decision:9b2c0d2e-0000-4000-8000-000000000002',
          sourceLabel:
            "Gopikrishnan Sasikumar's decision: worth doing outside the strategy bets",
          quote:
            'Outside the bets: It serves the decided bet that NGOs bear the running costs. (accepted by Gopikrishnan Sasikumar)',
        }),
      );
      expect(d.label).toBe("Gopikrishnan's decision, 9 Dec");
      expect(hasRawId(d.label)).toBe(false);
    });

    it('a web source names its site and links to it', () => {
      const s = sourceOf(
        ev({
          kind: 'source',
          recordedBy: 'judge',
          sourceRef: 'web:https://www.example.org/report',
          sourceLabel: null,
        }),
      );
      expect(s.label).toBe('Web · example.org');
      expect(s.href).toBe('https://www.example.org/report');
    });
  });

  describe('the bet decision line, from its type', () => {
    const decision = ev({
      ideaPieceId: 'piece-strategy',
      criterionKey: 'names_bet',
      kind: 'source',
      recordedBy: 'code_check',
      sourceRef: 'bet_decision:9b2c0d2e-0000-4000-8000-000000000002',
      sourceLabel:
        "Gopikrishnan Sasikumar's decision: worth doing outside the strategy bets",
      quote:
        'Outside the bets: It serves the decided bet that NGOs bear the ongoing running costs of the software after pilot funding. (accepted by Gopikrishnan Sasikumar)',
    });

    it('names the bet it serves in plain words, not "Outside the bets: It serves…"', () => {
      const view = checkViewEvidence(decision, [BET]);
      expect(view.text).toBe(
        'Gopikrishnan accepted this as serving the “NGOs bear the ongoing running costs of the software after pilot funding” bet, 9 Dec.',
      );
      expect(view.text).not.toMatch(/Outside the bets/);
    });

    it('says "outside the strategy bets" only for a decision that names no bet', () => {
      expect(
        betDecisionText({ name: 'Priya Nair', bet: null, at: D9, sources: [] }),
      ).toBe(
        'Priya accepted this as worth doing outside the strategy bets, 9 Dec.',
      );
    });

    it("keeps the writer's short bet name only when its words are the statement's", () => {
      expect(shortBetName('NGOs bear running costs', BET.statement)).toBe(
        'NGOs bear running costs',
      );
      expect(shortBetName('NGOs pay licence fees', BET.statement)).toBeNull();
      expect(shortBetName('bet_decision:abc', BET.statement)).toBeNull();
    });
  });

  describe("the writer's input", () => {
    const input = () =>
      writerInput({
        title: 'Integrate OpenRouter for more model providers',
        pieces: [
          piece('idea'),
          piece('strategy'),
          piece('prd', { state: 'open', lockedAt: null }),
        ],
        criteria,
        evidence: [
          // The same answer met three checks: one fact, not three.
          ev({ criterionKey: 'who_it_affects' }),
          ev({ criterionKey: 'pain_or_gain' }),
          ev({ criterionKey: 'clear_why' }),
          // A fragment of a longer quote is folded into it.
          ev({ criterionKey: 'clear_why', quote: 'in Hindi and Tamil' }),
          ev({
            criterionKey: 'clear_why',
            kind: 'source',
            recordedBy: 'judge',
            sourceRef: ANALYTICS_REF,
            sourceLabel: 'Roleplays by language',
            quote:
              '148 of 827 completed roleplays in the last 90 days were in Hindi (17.9%).',
          }),
          // A later correction.
          ev({
            criterionKey: 'who_it_affects',
            quote:
              'Correction: the evidence supports Hindi and Kannada, not Tamil.',
            createdAt: D10,
          }),
          // Withdrawn, not counted and missing evidence never reach the writer.
          ev({ quote: 'Withdrawn words.', withdrawnAt: D9 }),
          ev({ quote: 'Not counted.', counts: false }),
          ev({ quote: 'Missing.', grade: 'missing' }),
          // An open piece's evidence waits until it locks.
          ev({
            ideaPieceId: 'piece-prd',
            criterionKey: 'user_story',
            quote: 'As an admin I want models.',
          }),
          // Code renders the bet decision; an evidence plan becomes "Evidence to gather".
          ev({
            ideaPieceId: 'piece-strategy',
            criterionKey: 'names_bet',
            kind: 'source',
            recordedBy: 'code_check',
            sourceRef: 'bet_decision:9b2c0d2e-0000-4000-8000-000000000002',
            sourceLabel:
              "Gopikrishnan Sasikumar's decision: worth doing outside the strategy bets",
            quote:
              'Outside the bets: It serves the decided bet that NGOs bear the ongoing running costs of the software after pilot funding. (accepted by Gopikrishnan Sasikumar)',
          }),
          ev({
            ideaPieceId: 'piece-strategy',
            criterionKey: 'names_bet',
            sourceRef: 'evidence_plan:q1',
            quote:
              'Run a two-week test with two NGOs and compare the judge rates.',
          }),
        ],
        answers: [
          {
            questionId: 'q9',
            text: 'Who does this affect?',
            answer: 'Learners who practise roleplays in Hindi and Tamil.',
            userId: OWNER,
            name: 'Gopikrishnan Sasikumar',
            pieceAgent: 'idea',
            at: D9,
          } satisfies DocAnswer,
        ],
        statements: [BET],
        write: ['summary', 'problem'],
      });

    it('keeps each distinct fact once, with every check it serves', () => {
      const facts = input().facts;
      const learners = facts.filter((f) =>
        /Learners who practise/.test(f.text),
      );
      expect(learners).toHaveLength(1);
      expect(learners[0].context).toEqual(
        expect.arrayContaining([
          'Problem & evidence · Names the user group it affects',
          'Problem & evidence · Names a real pain or a real gain',
          'Problem & evidence · Clear about why it matters',
        ]),
      );
      expect(facts.some((f) => f.text === 'in Hindi and Tamil')).toBe(false);
      expect(facts.map((f) => f.text)).not.toEqual(
        expect.arrayContaining([
          'Withdrawn words.',
          'Not counted.',
          'Missing.',
          'As an admin I want models.',
        ]),
      );
    });

    it('puts a correction after what it corrects, marked, so the later one wins', () => {
      const facts = input().facts;
      const last = facts[facts.length - 1];
      expect(last.text).toMatch(/^Correction: .*Kannada/);
      expect(last.correction).toBe(true);
      expect(facts.findIndex((f) => /Tamil\.$/.test(f.text))).toBeLessThan(
        facts.length - 1,
      );
    });

    it('takes bet decisions and evidence plans out of the facts', () => {
      const i = input();
      expect(i.facts.some((f) => /Outside the bets/.test(f.text))).toBe(false);
      expect(i.decision?.bet).toMatch(/^NGOs bear/);
      expect(i.evidenceToGather).toEqual([
        'Run a two-week test with two NGOs and compare the judge rates.',
      ]);
      expect(i.pieces).toBe(2);
      expect(i.checks).toBe(4);
    });

    it('gives the writer readable source labels, never raw refs', () => {
      const i = input();
      for (const s of Object.values(i.sources))
        expect(hasRawId(s.label)).toBe(false);
    });

    it('fragments: a piece of a longer quote', () => {
      expect(
        isFragmentOf('in Hindi and Tamil', 'Learners in Hindi and Tamil.'),
      ).toBe(true);
      expect(
        isFragmentOf('Learners in Hindi', 'Teachers in Hindi and Tamil.'),
      ).toBe(false);
    });
  });

  describe('the number check', () => {
    const input = writerInput({
      title: 'Integrate OpenRouter',
      pieces: [piece('idea')],
      criteria,
      evidence: [
        ev({
          quote:
            'In the last 90 days, 148 of 827 completed roleplays (17.9%) were in Hindi.',
        }),
        ev({
          criterionKey: 'pain_or_gain',
          quote:
            'Errors per 100 AI turns: English 8.5, Hindi 13.4 and a total of 1,200 turns.',
        }),
      ],
      answers: [],
      statements: [],
      write: ['summary', 'problem', 'success'],
    });

    it('reads numbers the same way whatever their commas', () => {
      expect(numbersIn('1,200 and 17.9% and 3.')).toEqual([
        '1200',
        '17.9',
        '3',
      ]);
      expect(allowedNumbers(input).has('1200')).toBe(true);
    });

    it('drops a sentence whose number is not in the inputs, and says why', () => {
      const out = readWriterOutput(
        JSON.stringify({
          summary: {
            text: 'In the last 90 days, 148 of 827 completed roleplays were in Hindi. About 20% of all roleplays are in Hindi.',
            facts: ['F1'],
          },
          problem: {
            who: {
              text: 'Learners in Hindi, 1,200 AI turns in all.',
              facts: ['F2'],
            },
          },
          success: {
            target: {
              text: 'The Hindi error rate drops below 13.4.',
              facts: ['F2'],
            },
            baseline: {
              label: 'Errors per 100 AI turns',
              bars: [
                { label: 'English', value: 8.5 },
                { label: 'Hindi', value: 13.4 },
                { label: 'Kannada', value: 86.2 },
              ],
              facts: ['F2'],
            },
          },
        }),
        input,
      );
      expect(out.content.summary?.text).toBe(
        'In the last 90 days, 148 of 827 completed roleplays were in Hindi.',
      );
      expect(out.problems).toEqual(
        expect.arrayContaining([
          'summary: 20 is not in the facts',
          'success.baseline: 86.2 is not in the facts',
        ]),
      );
      expect(out.content.problem?.who?.text).toBe(
        'Learners in Hindi, 1,200 AI turns in all.',
      );
      expect(out.content.success?.baseline?.bars.map((b) => b.label)).toEqual([
        'English',
        'Hindi',
      ]);
      expect(out.content.summary?.sources.length).toBeGreaterThan(0);
    });

    it('drops ids and fragments; only whole sentences are kept', () => {
      const out = readWriterOutput(
        JSON.stringify({
          summary: {
            text: 'See F2 for the numbers. for better quality in Hindi. Learners in Hindi get weaker roleplays.',
            facts: [],
          },
        }),
        input,
      );
      expect(out.content.summary?.text).toBe(
        'Learners in Hindi get weaker roleplays.',
      );
      expect(out.problems).toEqual([
        'summary: an id or a reference was written into the text',
        'summary: "for better quality in Hindi." is not a whole sentence',
      ]);
    });

    it('never lists a superseded claim as an open question (hub-fixes 12-10)', () => {
      const out = readWriterOutput(
        JSON.stringify({
          openQuestions: [
            {
              text: 'The superseded claim that Tamil is supported has no evidence yet.',
              facts: [],
            },
            {
              text: 'There is no language judge data for Marathi roleplays yet.',
              facts: [],
            },
          ],
        }),
        { ...input, write: ['openQuestions'] },
      );
      expect(out.content.openQuestions?.map((q) => q.text)).toEqual([
        'There is no language judge data for Marathi roleplays yet.',
      ]);
      expect(out.problems).toContain(
        'openQuestions: a superseded claim was listed',
      );
    });

    it('the writer prompt drops superseded claims and never lists them (hub-fixes 12-10)', () => {
      const text = readFileSync(
        join(__dirname, '../../prompts/product_hub/prd_writer.txt'),
        'utf8',
      );
      expect(text).toMatch(/A superseded claim is dropped/);
      expect(text).toMatch(/openQuestions included/);
      expect(text).not.toMatch(/put it in openQuestions/);
      expect(text).not.toMatch(/, a superseded claim\)/);
    });

    it('treats an answer that is not JSON as nothing written', () => {
      const out = readWriterOutput('Sure! Here is the PRD.', input);
      expect(out.problems).toEqual(['the answer was not JSON']);
      expect(out.content.summary).toBeNull();
    });
  });

  describe('which pass, which sections, and the empty states', () => {
    it('a piece that locks again after a reopen is a relock; an open one changes nothing', () => {
      const pieces = [piece('idea'), piece('strategy')];
      const basis = basisOf(pieces);
      expect(changedSince(pieces, basis)).toEqual([]);
      const relocked = [piece('idea', { lockedAt: D10 }), piece('strategy')];
      expect(changedSince(relocked, basis).map((c) => c.kind)).toEqual([
        'relocked',
      ]);
      const reopened = [
        piece('idea', { state: 'open', lockedAt: null }),
        piece('strategy'),
      ];
      expect(changedSince(reopened, basis)).toEqual([]);
      expect(
        changedSince([...pieces, piece('prd')], basis).map((c) => c.kind),
      ).toEqual(['locked']);
    });

    it("writes the locked piece's sections and the Summary", () => {
      expect(sectionsToWrite([piece('strategy')], false, [])).toEqual([
        'summary',
        'goal',
        'evidence',
        'openQuestions',
      ]);
    });

    it('a section no locked piece writes waits on the piece still being asked', () => {
      const states = sectionStates([
        piece('idea'),
        piece('strategy'),
        piece('prd', { state: 'open', lockedAt: null }),
      ]);
      expect(states.find((s) => s.key === 'userStory')?.waitingOn).toEqual({
        label: 'Requirements & scope',
        added: true,
      });
      expect(states.find((s) => s.key === 'goal')?.waitingOn).toBeNull();
    });
  });

  describe('the Markdown export uses the document version', () => {
    it('has the headings, the bet line and readable sources', () => {
      const md = prdDocumentMarkdown({
        code: 'OPP-0999',
        title: 'Integrate OpenRouter',
        version: 3,
        writtenAt: D10,
        viewerId: OWNER,
        body: {
          content: {
            summary: {
              text: 'Learners in Hindi get weaker roleplays.',
              sources: ['a'],
            },
            problem: null,
            goal: {
              text: null,
              wontDo: null,
              decision: {
                name: 'Gopikrishnan Sasikumar',
                bet: 'NGOs bear running costs',
                at: D9,
                sources: [],
              },
            },
            scope: null,
            userStory: null,
            acceptance: [{ text: 'An admin can pick a model.', sources: [] }],
            success: null,
            evidence: null,
            openQuestions: null,
          },
          sources: {
            a: {
              key: 'a',
              kind: 'answer',
              label: "Gopikrishnan's answer, 9 Dec",
              href: null,
              userId: OWNER,
              at: D9,
            },
          },
          evidenceToGather: [],
          checks: 15,
          pieces: 3,
        },
      });
      expect(md).toContain('## Summary');
      expect(md).toContain('Sources: Your answer, 9 Dec');
      expect(md).toContain(
        'Gopikrishnan accepted this as serving the “NGOs bear running costs” bet, 9 Dec.',
      );
      expect(md).toContain('1. An admin can pick a model.');
      expect(md).toContain('Written from 15 checks across 3 sections.');
    });
  });

  // ── The service: lazy write, retry, the toggle ──────────────────────────────

  class MemoryPrdStore implements PrdDocumentStorePort {
    rows: PrdVersionRow[] = [];
    async passes(ideaId: string) {
      return this.rows
        .filter((r) => r.ideaId === ideaId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    async start(p: NewPass) {
      if (
        this.rows.some((r) => r.ideaId === p.ideaId && r.status === 'writing')
      )
        return null;
      const id = `pass-${this.rows.length + 1}`;
      this.rows.push({
        id,
        ideaId: p.ideaId,
        version: null,
        status: 'writing',
        trigger: p.trigger,
        triggerPieces: p.triggerPieces,
        label: '',
        basis: p.basis,
        sectionsWritten: [],
        body: null,
        error: null,
        createdAt: new Date(Date.now() + this.rows.length),
        writtenAt: null,
        author: 'hub',
        authorUserId: null,
        authorName: null,
        changeSummary: null,
      });
      return id;
    }
    async addPersonVersion(v: PersonVersion) {
      const latest = Math.max(0, ...this.rows.map((x) => x.version ?? 0));
      if (latest !== v.baseVersion) return null;
      this.rows.push({
        id: `person-${this.rows.length + 1}`,
        ideaId: v.ideaId,
        version: latest + 1,
        status: 'written',
        trigger: v.trigger,
        triggerPieces: [],
        label: v.label,
        basis: v.basis,
        sectionsWritten: v.sectionsWritten,
        body: v.body,
        error: null,
        createdAt: new Date(Date.now() + this.rows.length),
        writtenAt: new Date(),
        author: 'person',
        authorUserId: v.authorUserId,
        authorName: NAMES[v.authorUserId] ?? null,
        changeSummary: v.changeSummary,
      });
      return latest + 1;
    }
    async written(id: string, r: PassResult) {
      const row = this.rows.find((x) => x.id === id)!;
      const version = Math.max(0, ...this.rows.map((x) => x.version ?? 0)) + 1;
      Object.assign(row, {
        status: 'written',
        version,
        label: r.label,
        body: r.body,
        writtenAt: new Date(),
      });
      return version;
    }
    async failed(id: string, error: string) {
      Object.assign(this.rows.find((x) => x.id === id)!, {
        status: 'failed',
        error,
      });
    }
    async passesToday(ideaId: string) {
      return this.rows.filter((r) => r.ideaId === ideaId).length;
    }
  }

  class FakeWriter implements PrdWriterPort {
    calls: PrdWriterCall[] = [];
    constructor(private readonly answers: (string | Error)[]) {}
    async model() {
      return 'gemini-2.5-flash';
    }
    async write(call: PrdWriterCall): Promise<PrdWriterAnswer> {
      this.calls.push(call);
      const next =
        this.answers[Math.min(this.calls.length - 1, this.answers.length - 1)];
      if (next instanceof Error) throw next;
      return {
        text: next,
        model: 'gemini-2.5-flash',
        inputTokens: 1000,
        outputTokens: 500,
        costUsd: 0.002,
      };
    }
  }

  const good = JSON.stringify({
    summary: {
      text: 'Learners who practise roleplays in Hindi get weaker roleplays.',
      facts: ['F1'],
    },
    problem: {
      who: {
        text: 'Learners who practise roleplays in Hindi and Kannada.',
        facts: ['F1'],
      },
    },
  });

  const world = (
    writer: FakeWriter,
    hubFor: number[] = [OWNER, PO, LEADER, OTHER],
  ) => {
    const store = new MemoryPrdStore();
    const pieces = [
      piece('idea'),
      piece('strategy', { state: 'open', lockedAt: null }),
      // A needed piece the PRD isn't written from: never "being updated".
      piece('engineering', {
        pieceKey: 'engineering_doc',
        piecePosition: 5,
        state: 'open',
        lockedAt: null,
      }),
    ];
    const tx = {
      idea: async () => ({
        id: IDEA,
        ownerUserId: OWNER,
        state: 'opportunity',
        typeId: null,
      }),
      pieces: async () => pieces,
      criteria: async () => criteria,
      evidence: async () => [ev({})],
      opportunity: () => ({ ideaTitle: async () => 'Integrate OpenRouter' }),
    };
    const pieceStore = {
      read: async (_id: string, fn: (t: unknown) => unknown) => fn(tx),
    };
    const opportunities = {
      byCode: async (code: string) =>
        code === 'OPP-0999'
          ? {
              code: 'OPP-0999',
              ideaId: IDEA,
              title: 'Integrate OpenRouter',
              ownerUserId: OWNER,
              leaderUserId: LEADER,
            }
          : null,
      answers: async () => [],
      leaderSettings: async () => ({ productOwnerUserId: PO }),
      names: async (ids: number[]) =>
        new Map(ids.map((id) => [id, NAMES[id] ?? null])),
    };
    const toggles = {
      hasToggle: async (userId: number) => hubFor.includes(userId),
    };
    const service = new PrdDocumentService(
      store,
      pieceStore as never,
      opportunities as never,
      writer,
      toggles as never,
      { statements: async () => ({ version: 1, statements: [BET] }) } as never,
    );
    const settle = () => Promise.all([...service.running]);
    return { store, service, settle, pieces };
  };

  describe('the service', () => {
    it('writes an existing Opportunity with no document on its first open: "writing", then the version', async () => {
      const writer = new FakeWriter([good]);
      const w = world(writer);
      const first = await w.service.read(PO, 'OPP-0999');
      expect(first.status).toBe('writing');
      expect(first.version).toBeNull();
      await w.settle();
      const then = await w.service.read(PO, 'OPP-0999');
      expect(then.status).toBe('ready');
      expect(then.version?.version).toBe(1);
      expect(then.version?.content.summary?.text).toMatch(/Learners/);
      expect(then.versions).toHaveLength(1);
      expect(w.store.rows[0].trigger).toBe('first_open');
      // The strategy piece is open: the user story waits on nothing it writes; Goal waits on it.
      expect(
        then.sections.find((s) => s.key === 'goal')?.waitingOn?.label,
      ).toBe('Strategy fit');
      expect(then.beingUpdated).toEqual(['Strategy fit']);
      expect(then.markdown).toContain('# OPP-0999 · Integrate OpenRouter');
      expect(writer.calls).toHaveLength(1);
    });

    it('a failed pass shows "failed" and is not retried by itself; Retry writes it', async () => {
      const writer = new FakeWriter([new Error('Gemini is down'), good]);
      const w = world(writer);
      await w.service.read(OWNER, 'OPP-0999');
      await w.settle();
      const failed = await w.service.read(OWNER, 'OPP-0999');
      expect(failed.status).toBe('failed');
      expect(failed.failed?.message).toBe("Couldn't write the PRD.");
      await w.settle();
      expect(writer.calls).toHaveLength(1);
      const retried = await w.service.retry(OWNER, 'OPP-0999');
      expect(['writing', 'ready']).toContain(retried.status);
      expect(w.store.rows.some((r) => r.trigger === 'retry')).toBe(true);
      await w.settle();
      expect((await w.service.read(OWNER, 'OPP-0999')).status).toBe('ready');
    });

    it('retries once when a number is not in the facts, and keeps the clean answer', async () => {
      const bad = JSON.stringify({
        summary: { text: 'About 40% of learners use Hindi.', facts: [] },
      });
      const writer = new FakeWriter([bad, good]);
      const w = world(writer);
      await w.service.read(OWNER, 'OPP-0999');
      await w.settle();
      expect(writer.calls).toHaveLength(2);
      expect(writer.calls[1].feedback).toMatch(/40 is not in the facts/);
      const view = await w.service.read(OWNER, 'OPP-0999');
      expect(view.version?.content.summary?.text).not.toMatch(/40/);
    });

    it('a later lock writes a new version from the version before', async () => {
      const writer = new FakeWriter([good]);
      const w = world(writer);
      await w.service.read(OWNER, 'OPP-0999');
      await w.settle();
      w.pieces[1].state = 'locked';
      w.pieces[1].lockedAt = D10;
      w.service.afterPieceWrite(IDEA);
      await new Promise((r) => setTimeout(r, 0));
      await w.settle();
      const view = await w.service.read(OWNER, 'OPP-0999');
      expect(view.versions.map((v) => v.version)).toEqual([2, 1]);
      expect(view.versions[0].label).toBe('all sections locked');
      expect(w.store.rows.find((r) => r.version === 2)?.trigger).toBe('locked');
    });

    it('refuses without PRODUCT_HUB, and writes nothing for an owner without it', async () => {
      const writer = new FakeWriter([good]);
      const w = world(writer, [PO]);
      await expect(w.service.read(OWNER, 'OPP-0999')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      const view = await w.service.read(PO, 'OPP-0999');
      expect(view.status).toBe('empty');
      expect(writer.calls).toHaveLength(0);
    });
  });

  // ── 12-10: a person edits a section; the writer never overwrites it ─────────

  describe('editing a section', () => {
    const later = JSON.stringify({
      summary: {
        text: 'Learners in Hindi and Kannada get weaker roleplays than in English.',
        facts: ['F1'],
      },
      goal: { text: { text: 'Better roleplays in Hindi.', facts: ['F1'] } },
    });
    const written = async (answers: string[] = [good, later]) => {
      const w = world(new FakeWriter(answers));
      await w.service.read(OWNER, 'OPP-0999');
      await w.settle();
      return w;
    };
    const lockStrategy = async (w: Awaited<ReturnType<typeof written>>) => {
      w.pieces[1].state = 'locked';
      w.pieces[1].lockedAt = D10;
      w.service.afterPieceWrite(IDEA);
      await new Promise((r) => setTimeout(r, 0));
      await w.settle();
    };

    it('saves a new version with its author, time and line on what changed', async () => {
      const w = await written();
      const before = await w.service.read(LEADER, 'OPP-0999');
      expect(before.canEdit).toBe(true);
      expect(before.version?.sectionMarkdown.summary).toMatch(/^Learners who/);
      const view = await w.service.editSection(LEADER, 'OPP-0999', 'summary', {
        markdown: 'Hindi learners get **weaker** roleplays.\n\n- one\n- two',
        summary: 'Shorter summary',
        baseVersion: 1,
      });
      expect(view.version?.version).toBe(2);
      expect(view.versions[0]).toMatchObject({
        version: 2,
        label: 'Summary edited',
        author: { kind: 'person', name: 'You' },
        changeSummary: 'Shorter summary',
      });
      expect(view.versions[1].author).toEqual({ kind: 'hub', name: null });
      expect(view.version?.edits.summary).toMatchObject({
        name: 'You',
        markdown: 'Hindi learners get **weaker** roleplays.\n\n- one\n- two',
      });
      // Others see who wrote it; the export carries the edit.
      const owner = await w.service.read(OWNER, 'OPP-0999');
      expect(owner.versions[0].author.name).toBe('Asha Rao');
      expect(owner.version?.edits.summary.name).toBe('Asha Rao');
      expect(owner.markdown).toContain(
        'Hindi learners get **weaker** roleplays.',
      );
      expect(owner.markdown).toContain('_Edited by Asha Rao,');
      // Version 1 stays as the Hub wrote it.
      const v1 = await w.service.read(OWNER, 'OPP-0999', 1);
      expect(v1.version?.edits).toEqual({});
    });

    it('lets the owner, the leader and the product owner edit, and nobody else', async () => {
      const w = await written();
      const other = await w.service.read(OTHER, 'OPP-0999');
      expect(other.canEdit).toBe(false);
      await expect(
        w.service.editSection(OTHER, 'OPP-0999', 'summary', {
          markdown: 'Mine now.',
          baseVersion: 1,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await w.service.editSection(PO, 'OPP-0999', 'summary', {
        markdown: 'The product owner says so.',
        baseVersion: 1,
      });
      await w.service.editSection(OWNER, 'OPP-0999', 'scope', {
        markdown: '- Only Hindi.',
        baseVersion: 2,
      });
      expect(w.store.rows.filter((r) => r.author === 'person')).toHaveLength(2);
    });

    it('refuses an edit made from an older version, and an empty one', async () => {
      const w = await written();
      await w.service.editSection(OWNER, 'OPP-0999', 'summary', {
        markdown: 'First.',
        baseVersion: 1,
      });
      await expect(
        w.service.editSection(LEADER, 'OPP-0999', 'summary', {
          markdown: 'Second, from version 1.',
          baseVersion: 1,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(
        w.service.editSection(OWNER, 'OPP-0999', 'summary', {
          markdown: '   ',
          baseVersion: 2,
        }),
      ).rejects.toThrow('Write the section first.');
    });

    it("keeps a person's edit when a piece locks later, and sets the Hub's new text aside to review", async () => {
      const w = await written();
      await w.service.editSection(OWNER, 'OPP-0999', 'summary', {
        markdown: 'My summary.',
        baseVersion: 1,
      });
      await lockStrategy(w);
      const view = await w.service.read(OWNER, 'OPP-0999');
      expect(view.version?.version).toBe(3);
      expect(view.versions[0].author.kind).toBe('hub');
      // The edit stands; the writer's summary waits for review; Goal, not edited, is the Hub's.
      expect(view.version?.edits.summary.markdown).toBe('My summary.');
      expect(view.version?.sectionMarkdown.summary).toBe('My summary.');
      expect(
        (view.version?.proposals.summary.content as { text: string }).text,
      ).toMatch(/Kannada/);
      expect(view.version?.content.goal?.text?.text).toBe(
        'Better roleplays in Hindi.',
      );
      expect(view.markdown).toContain('My summary.');
      expect(view.markdown).not.toContain('than in English');
    });

    it("takes the Hub's new text on review: the section follows the interview again", async () => {
      const w = await written();
      await w.service.editSection(OWNER, 'OPP-0999', 'summary', {
        markdown: 'My summary.',
        baseVersion: 1,
      });
      await lockStrategy(w);
      const view = await w.service.reviewSection(OWNER, 'OPP-0999', 'summary', {
        choice: 'hub',
        baseVersion: 3,
      });
      expect(view.version?.version).toBe(4);
      expect(view.versions[0]).toMatchObject({
        label: "Summary: the Hub's new text taken",
        author: { kind: 'person', name: 'You' },
      });
      expect(view.version?.edits.summary).toBeUndefined();
      expect(view.version?.proposals.summary).toBeUndefined();
      expect(view.version?.content.summary?.text).toMatch(/Kannada/);
    });

    it('keeps the edit on review, and has nothing to review after that', async () => {
      const w = await written();
      await w.service.editSection(OWNER, 'OPP-0999', 'summary', {
        markdown: 'My summary.',
        baseVersion: 1,
      });
      await lockStrategy(w);
      const view = await w.service.reviewSection(OWNER, 'OPP-0999', 'summary', {
        choice: 'mine',
        baseVersion: 3,
      });
      expect(view.version?.edits.summary.markdown).toBe('My summary.');
      expect(view.version?.proposals.summary).toBeUndefined();
      await expect(
        w.service.reviewSection(OWNER, 'OPP-0999', 'summary', {
          choice: 'hub',
          baseVersion: 4,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  // ── 12-10: a correction feeds the writer ────────────────────────────────────

  describe('a corrected answer', () => {
    it('writes the PRD again when a version exists, and not before', async () => {
      const writer = new FakeWriter([good, good]);
      const w = world(writer);
      w.service.afterCorrection(IDEA, OWNER);
      await new Promise((r) => setTimeout(r, 0));
      await w.settle();
      expect(w.store.rows).toHaveLength(0);
      await w.service.read(OWNER, 'OPP-0999');
      await w.settle();
      w.service.afterCorrection(IDEA, OWNER);
      await new Promise((r) => setTimeout(r, 0));
      await w.settle();
      const view = await w.service.read(OWNER, 'OPP-0999');
      expect(view.versions.map((v) => v.label)).toEqual([
        'an answer corrected',
        expect.any(String),
      ]);
      expect(w.store.rows[0].trigger).toBe('first_open');
      expect(w.store.rows[1].trigger).toBe('corrected');
      expect(writer.calls).toHaveLength(2);
    });

    it('knows which evidence was taken from the corrected answer', () => {
      const answer =
        'Tamil, Hindi and Kannada roleplays sound weaker than English ones.';
      expect(quotesAnswer(answer, answer)).toBe(true);
      expect(
        quotesAnswer('Hindi and Kannada roleplays sound weaker', answer),
      ).toBe(true);
      expect(quotesAnswer('weaker', answer)).toBe(false);
      expect(quotesAnswer('Costs went up last quarter.', answer)).toBe(false);
      expect(quotesAnswer(null, answer)).toBe(false);
    });
  });
});
