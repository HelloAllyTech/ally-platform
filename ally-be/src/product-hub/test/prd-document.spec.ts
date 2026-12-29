import { ConflictException, ForbiddenException } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  quotesAnswer,
  type StrategyStatement,
} from '../interview/interview.rules';
import { PRD_SECTION_OF_CHECK } from '../prd-document/prd-document.constants';
import {
  allowedNumbers,
  answerAssumed,
  basisOf,
  betDecisionText,
  changedSince,
  checkViewEvidence,
  docSectionsOf,
  draftBasisOf,
  draftHasMaterial,
  emptyContent,
  factLines,
  hasRawId,
  isExistingFinding,
  isFragmentOf,
  labelFor,
  NOTHING_EXISTS,
  numbersIn,
  prdDocumentMarkdown,
  PROPOSED_LINE,
  readBuildPlan,
  readWriterOutput,
  searchedLines,
  sectionMarkdown,
  sectionStates,
  sectionsToWrite,
  shortBetName,
  sourceOf,
  writerInput,
  type DocAnswer,
  type DocCriterion,
  type DocEvidence,
  type DocFinding,
  type DocPiece,
  type DocStep,
  type PrdDocBody,
  type WriterInput,
} from '../prd-document/prd-document.rules';
import { PrdDocumentService } from '../prd-document/prd-document.service';
import {
  betSentence,
  checkSentence,
  type OnePage,
  parseOnePage,
} from '../shelf/one-page.rules';
import { METRIC, rawPage } from './shelf.fixtures';
import type {
  NewPass,
  PassResult,
  PersonVersion,
  PrdDocumentStorePort,
  PrdVersionRow,
} from '../prd-document/prd-document.store';
import type {
  PrdBuildPlanCall,
  PrdWriterAnswer,
  PrdWriterCall,
  PrdWriterPort,
} from '../prd-document/prd-writer';

const IDEA = '00000000-0000-4000-8000-0000000000aa';
import type { JobHolder } from '../roles/hub-roles.rules';
import { testJobs } from './piece-world';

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
      expect(s.label).toBe('Outside Ally · example.org');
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
      // Chunk 10t: a strategy fit taken without a source is an assumption too.
      expect(sectionsToWrite([piece('strategy')], false, [])).toEqual([
        'summary',
        'goal',
        'assumptions',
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
    /** Chunk 10t: set by a test that gives the idea research. */
    research?: PrdDocumentStorePort['research'];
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
    jobs: Record<string, JobHolder[]> = {},
    /** It stands on an approved bet. */
    bet = false,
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
      leaderSettings: async () => ({
        productOwnerUserId: PO,
        jobs: testJobs(jobs),
      }),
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
      bet ? { bets: async () => [{}] as never } : undefined,
      { ownerIds: async () => [PO] },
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
      expect(view.versions[0].label).toBe('all sections agreed');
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
    const written = async (
      jobs: Record<string, JobHolder[]> = {},
      bet = false,
    ) => {
      const w = world(new FakeWriter([good, later]), undefined, jobs, bet);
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

    it('12-30: once Settings names who updates the Roadmap, the owner only reads', async () => {
      const w = await written({
        update_roadmap: [
          { kind: 'auto', auto: 'opportunity_leader' },
          { kind: 'person', userId: OTHER },
        ],
      });
      expect((await w.service.read(OWNER, 'OPP-0999')).canEdit).toBe(false);
      for (const id of [LEADER, OTHER, PO])
        expect((await w.service.read(id, 'OPP-0999')).canEdit).toBe(true);
      await expect(
        w.service.editSection(OWNER, 'OPP-0999', 'summary', {
          markdown: 'Mine.',
          baseVersion: 1,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('12-30: only the product owner rewrites the part that holds an approved bet', async () => {
      const w = await written({}, true);
      const edit = (id: number, key: string, baseVersion = 1) =>
        w.service.editSection(id, 'OPP-0999', key, {
          markdown: 'Something easier.',
          baseVersion,
        });
      await expect(edit(LEADER, 'success')).rejects.toThrow(/Change the bet/);
      await expect(edit(LEADER, 'summary')).resolves.toBeDefined();
      await expect(edit(PO, 'success', 2)).resolves.toBeDefined();
      // Without a bet it is the leader's, as before.
      const old = await written();
      await expect(
        old.service.editSection(LEADER, 'OPP-0999', 'success', {
          markdown: 'Something easier.',
          baseVersion: 1,
        }),
      ).resolves.toBeDefined();
    });

    it('12-30: an approved change replaces the old bet in the PRD, and keeps the rest', async () => {
      const w = await written({}, true);
      const page = parseOnePage(rawPage(), [METRIC]) as OnePage;
      const next: OnePage = {
        ...page,
        bet: { ...page.bet, who: 'returning operators' },
      };
      await w.service.editSection(PO, 'OPP-0999', 'success', {
        markdown: `${betSentence(page)}\n\n${checkSentence(page)}\n\nCount calls too.`,
        baseVersion: 1,
      });
      await w.service.betChanged(IDEA, PO, page, next);
      const view = await w.service.read(OWNER, 'OPP-0999');
      expect(view.version?.version).toBe(3);
      expect(view.versions[0].label).toBe('The bet changed');
      const said = view.version!.sectionMarkdown.success!;
      expect(said).toContain('for returning operators');
      expect(said).not.toContain('for new operators');
      expect(said).toContain('Count calls too.');
      // A PRD with no written version is left alone, and nothing is thrown.
      await expect(
        world(new FakeWriter([good])).service.betChanged(IDEA, PO, page, next),
      ).resolves.toBeUndefined();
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

  // ── Chunk 10t: Users and context, What already exists, Requirements, Assumptions ──

  describe('the sections the old Roadmap PRD had (chunk 10t)', () => {
    const finding = (over: Partial<DocFinding>): DocFinding => ({
      criterionKey: 'scope_boundary',
      text: 'The roleplay screen already lets an admin pick a voice per language.',
      sourceLabel: 'ally-web/apps/ally-admin-dashboard/src/pages/Roleplay.tsx',
      sourceRef: null,
      confidence: 0.85,
      ideaPieceId: 'piece-idea',
      at: D9,
      ...over,
    });
    const step = (over: Partial<DocStep>): DocStep => ({
      tool: 'search_code',
      status: 'done',
      label: 'Searched the code',
      detail: '3 files',
      ...over,
    });

    const researched = () =>
      writerInput({
        title: 'Pick a model per roleplay',
        pieces: [
          piece('idea'),
          piece('strategy'),
          piece('prd', { state: 'open', lockedAt: null }),
        ],
        criteria,
        evidence: [ev({})],
        answers: [
          // A confirm on a card no research backed: taken as true.
          {
            questionId: 'q1',
            text: 'Do NGOs pay for the models they pick?',
            answer: 'Yes, the NGO pays for the model it picks.',
            userId: OWNER,
            name: 'Gopikrishnan Sasikumar',
            pieceAgent: 'idea',
            at: D9,
            answerVia: 'confirm',
            cardSources: ['Your idea'],
          },
          // An option backed by analytics is not an assumption.
          {
            questionId: 'q2',
            text: 'Which language is used most?',
            answer: 'Hindi',
            userId: OWNER,
            name: 'Gopikrishnan Sasikumar',
            pieceAgent: 'idea',
            at: D9,
            answerVia: 'option',
            cardSources: [],
            options: [{ label: 'Hindi', sources: ['Analytics'] }],
          },
          // A person's own words are their decision, not an assumption.
          {
            questionId: 'q3',
            text: 'What is out of scope?',
            answer: 'Billing NGOs for model use is out of scope.',
            userId: OWNER,
            name: 'Gopikrishnan Sasikumar',
            pieceAgent: 'idea',
            at: D9,
            answerVia: 'own_words',
          },
        ],
        statements: [BET],
        write: ['summary', 'existing', 'assumptions'],
        research: {
          findings: [
            finding({}),
            finding({
              text: 'The Product Manual page "Voices" says each language has its own voice.',
              sourceLabel: 'Voices',
              sourceRef: 'manual:voices',
              confidence: 0.6,
            }),
            // Needs, the web, guidance and the strategy are not what the product does.
            finding({
              text: '148 roleplays were in Hindi.',
              sourceRef: ANALYTICS_REF,
              sourceLabel: 'Roleplays by language',
            }),
            finding({
              text: 'A blog says models differ.',
              sourceRef: 'web:https://example.com/models',
            }),
            finding({
              text: 'Keep the scope small.',
              sourceRef: 'context:FP-0142',
            }),
            finding({
              text: 'NGOs bear running costs.',
              sourceRef: '9b2c0d2e-0000-4000-8000-000000000002',
              sourceLabel: 'Bets',
            }),
            // A finding for a piece still open waits until it locks.
            finding({
              text: 'The PRD screen has a model picker.',
              ideaPieceId: 'piece-prd',
            }),
          ],
          steps: [
            step({}),
            step({}),
            step({
              tool: 'wiki_search',
              label: 'Searched the wiki',
              detail: 'nothing found',
            }),
            step({
              tool: 'manual_search',
              status: 'failed',
              label: "Couldn't reach the Product Manual",
              detail: 'carried on without it',
            }),
            step({
              tool: 'analytics_usage',
              label: 'Checked usage',
              detail: 'last 90 days',
            }),
            step({
              tool: 'code_knowledge',
              status: 'running',
              label: 'Looking up what Ally already has',
              detail: null,
            }),
          ],
        },
      });

    it('gives the writer what research found the product already has, and nothing about needs', () => {
      const input = researched();
      const existing = input.facts.filter((f) =>
        f.sections.includes('existing'),
      );
      expect(existing.map((f) => f.text).sort()).toEqual([
        'The Product Manual page "Voices" says each language has its own voice.',
        'The roleplay screen already lets an admin pick a voice per language.',
      ]);
      const labels = existing.flatMap((f) =>
        f.sources.map((k) => input.sources[k].label),
      );
      expect(labels).toContain('Product Manual · Voices');
      expect(labels.join(' ')).not.toMatch(/manual:|analytics:/);
      expect(
        isExistingFinding({ sourceRef: 'web:https://x.org', sourceLabel: 'x' }),
      ).toBe(false);
      expect(
        isExistingFinding({
          sourceRef: 'manual:voices',
          sourceLabel: 'Voices',
        }),
      ).toBe(true);
    });

    it('says what research searched, from its trail, once each and never a need', () => {
      expect(researched().searched).toEqual([
        'Searched the code: 3 files',
        'Searched the wiki: nothing found',
        "Couldn't reach the Product Manual",
      ]);
      expect(searchedLines([])).toEqual([]);
    });

    it('marks what is taken as true without a checkable source', () => {
      const input = researched();
      const byText = (t: string) => input.facts.find((f) => f.text === t);
      expect(byText('Yes, the NGO pays for the model it picks.')?.assumed).toBe(
        'unsourced',
      );
      expect(byText('Hindi')?.assumed ?? null).toBeNull();
      expect(
        byText('Billing NGOs for model use is out of scope.')?.assumed ?? null,
      ).toBeNull();
      // Research below the settle bar is not sure.
      expect(
        byText(
          'The Product Manual page "Voices" says each language has its own voice.',
        )?.assumed,
      ).toBe('unsure');
      expect(factLines(input)).toMatch(/TAKEN AS TRUE: no checkable source/);
      expect(
        answerAssumed({
          questionId: 'q',
          text: 'x',
          answer: 'Yes',
          userId: OWNER,
          name: null,
          at: D9,
          answerVia: 'confirm',
          cardSources: ['Analytics'],
        }),
      ).toBe(false);
    });

    // A hand-made input: F1 has a source, F2 is taken as true, F3 has a number.
    const input: WriterInput = {
      title: 'Pick a model per roleplay',
      write: [
        'summary',
        'problem',
        'users',
        'existing',
        'scope',
        'requirements',
        'acceptance',
        'assumptions',
      ],
      facts: [
        {
          id: 'F1',
          text: 'The roleplay screen already lets an admin pick a voice per language.',
          context: ['What research found the product already has'],
          sections: ['existing'],
          sources: ['finding:Roleplay.tsx'],
          at: D9,
          correction: false,
        },
        {
          id: 'F2',
          text: 'Yes, the NGO pays for the model it picks.',
          context: ['Answer to: Do NGOs pay?'],
          sections: [],
          sources: ['answer:7:2026-12-09'],
          at: D9,
          correction: false,
          assumed: 'unsourced',
        },
        {
          id: 'F3',
          text: 'An admin can pick one of 3 models for a roleplay, and the choice saves within 2 seconds.',
          context: ['Requirements & scope · Acceptance criteria are testable'],
          sections: ['requirements'],
          sources: ['answer:7:2026-12-09'],
          at: D9,
          correction: false,
        },
      ],
      sources: {
        'finding:Roleplay.tsx': {
          key: 'finding:Roleplay.tsx',
          kind: 'finding',
          label: 'Roleplay.tsx',
          href: null,
        },
        'answer:7:2026-12-09': {
          key: 'answer:7:2026-12-09',
          kind: 'answer',
          label: "Gopikrishnan's answer, 9 Dec",
          href: null,
          userId: OWNER,
          at: D9,
        },
      },
      decision: null,
      betStatement: null,
      evidenceToGather: [],
      checks: 3,
      pieces: 1,
      searched: [
        'Searched the code: 3 files',
        'Searched the wiki: nothing found',
      ],
    };

    const newShape = {
      summary: { text: 'Admins pick a model per roleplay.', facts: ['F3'] },
      problem: {
        pain: {
          text: 'Admins cannot choose a model today for each roleplay.',
          facts: ['F1'],
        },
      },
      users: {
        who: { text: 'Admins who set up roleplays for NGOs.', facts: ['F3'] },
        context: {
          text: 'They set a roleplay up before learners practise it.',
          facts: ['F3'],
        },
      },
      existing: {
        text: {
          text: 'The roleplay screen already lets an admin pick a voice per language. Nothing like a model picker exists.',
          facts: ['F1'],
        },
        items: [],
      },
      requirements: [
        {
          title: 'Model picker on the roleplay',
          text: {
            text: 'An admin picks the model a roleplay runs on.',
            facts: ['F3'],
          },
          acceptance: [
            {
              text: 'An admin can pick one of 3 models for a roleplay, and the choice saves within 2 seconds.',
              facts: ['F3'],
            },
            {
              text: 'The picker shows 5 models when the list is long.',
              facts: ['F3'],
            },
          ],
        },
      ],
      acceptance: [{ text: 'An idea-wide criterion.', facts: ['F3'] }],
      assumptions: [
        {
          text: { text: 'The NGO pays for the model it picks.', facts: ['F2'] },
          check: { text: 'Ask two NGOs who pays for model use.', facts: [] },
        },
        {
          text: {
            text: 'The roleplay screen lets an admin pick a voice.',
            facts: ['F1'],
          },
          check: null,
        },
      ],
    };

    it('reads the new shape: each criterion under its requirement, numbers still checked', () => {
      const out = readWriterOutput(JSON.stringify(newShape), input);
      expect(out.layout).toBe(2);
      const [req] = out.content.requirements!;
      expect(req.title).toBe('Model picker on the roleplay');
      expect(req.acceptance.map((a) => a.text)).toEqual([
        'An admin can pick one of 3 models for a roleplay, and the choice saves within 2 seconds.',
      ]);
      expect(req.acceptance[0].sources).toEqual(['answer:7:2026-12-09']);
      // "5" is in no fact: that criterion is dropped, and said.
      expect(out.problems).toContain(
        'requirements 1.acceptance 2: 5 is not in the facts',
      );
      // No idea-wide list beside the requirements.
      expect(out.content.acceptance).toBeNull();
      expect(out.content.users?.who?.text).toBe(
        'Admins who set up roleplays for NGOs.',
      );
    });

    it('lists only what is taken as true as an assumption, with how to check it', () => {
      const out = readWriterOutput(JSON.stringify(newShape), input);
      expect(out.content.assumptions).toEqual([
        {
          text: {
            text: 'The NGO pays for the model it picks.',
            sources: ['answer:7:2026-12-09'],
          },
          check: { text: 'Ask two NGOs who pays for model use.', sources: [] },
        },
      ]);
      expect(out.problems.join('\n')).toMatch(
        /assumptions 2: cites no fact marked TAKEN AS TRUE/,
      );
    });

    it('What already exists says what was found and searched, never that nothing exists', () => {
      const out = readWriterOutput(JSON.stringify(newShape), input);
      expect(out.content.existing).toEqual({
        text: {
          text: 'The roleplay screen already lets an admin pick a voice per language.',
          sources: ['finding:Roleplay.tsx'],
        },
        items: [],
        searched: [
          'Searched the code: 3 files',
          'Searched the wiki: nothing found',
        ],
      });
      expect(out.problems.join('\n')).toMatch(
        /existing.text: says nothing exists/,
      );
      // Research found nothing: the section still says what it searched, and not "nothing exists".
      const none = readWriterOutput(
        JSON.stringify({
          existing: { text: null, items: [] },
          requirements: [],
        }),
        input,
      );
      expect(none.content.existing).toEqual({
        text: null,
        items: [],
        searched: [
          'Searched the code: 3 files',
          'Searched the wiki: nothing found',
        ],
      });
      const body = {
        content: { ...none.content, summary: null },
        sources: {},
        evidenceToGather: [],
        checks: 1,
        pieces: 1,
        layout: 2 as const,
      };
      const md = sectionMarkdown(body, 'existing', OWNER);
      expect(md).toContain(
        'Research found nothing about this in the places below.',
      );
      expect(md).toContain('That is not proof nothing is there');
      expect(md).toContain('- Searched the code: 3 files');
      expect(md).not.toMatch(/nothing exists/i);
      expect(NOTHING_EXISTS.test('No model picker exists today.')).toBe(true);
      expect(
        NOTHING_EXISTS.test('The voice picker exists on the roleplay screen.'),
      ).toBe(false);
    });

    it('reads the old shape as before: one acceptance list, no new sections, the old layout', () => {
      const old = readWriterOutput(
        JSON.stringify({
          summary: { text: 'Admins pick a model per roleplay.', facts: ['F3'] },
          problem: {
            who: { text: 'Admins who set up roleplays.', facts: ['F3'] },
          },
          acceptance: [
            {
              text: 'An admin can pick one of 3 models for a roleplay, and the choice saves within 2 seconds.',
              facts: ['F3'],
            },
          ],
        }),
        input,
      );
      expect(old.layout).toBeNull();
      expect(old.content.acceptance).toHaveLength(1);
      expect(old.content.problem?.who?.text).toBe(
        'Admins who set up roleplays.',
      );
      expect(old.content.users).toBeNull();
      expect(old.content.existing).toBeNull();
      expect(old.content.requirements).toBeNull();
      expect(old.content.assumptions).toBeNull();
      expect(old.problems).toEqual([]);
    });

    it('orders the sections by the version: old versions keep theirs', () => {
      const content = readWriterOutput(JSON.stringify(newShape), input).content;
      expect(docSectionsOf({ content: emptyContent() })).toEqual([
        'summary',
        'problem',
        'goal',
        'scope',
        'userStory',
        'acceptance',
        'success',
        'evidence',
        'openQuestions',
      ]);
      expect(docSectionsOf({ content, layout: 2 })).toEqual([
        'summary',
        'problem',
        'users',
        'existing',
        'goal',
        'scope',
        'userStory',
        'requirements',
        'assumptions',
        'success',
        'evidence',
        'openQuestions',
      ]);
      // An idea-wide list a version still holds keeps showing, after the requirements.
      expect(
        docSectionsOf({
          content: { ...content, acceptance: [{ text: 'x', sources: [] }] },
          layout: 2,
        }),
      ).toContain('acceptance');
    });

    it('exports the new sections in reading order, each requirement with its criteria', () => {
      const content = readWriterOutput(JSON.stringify(newShape), input).content;
      const md = prdDocumentMarkdown({
        code: 'OPP-0999',
        title: 'Pick a model per roleplay',
        version: 4,
        writtenAt: D10,
        viewerId: OWNER,
        body: {
          content,
          sources: input.sources,
          evidenceToGather: [],
          checks: 3,
          pieces: 1,
          layout: 2,
        },
      });
      const order = [
        '## Summary',
        '## Problem',
        '## Users and context',
        '## What already exists',
        '## Requirements',
        '## Assumptions',
      ].map((h) => md.indexOf(h));
      expect(order.every((i) => i >= 0)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
      expect(md).not.toContain('## Acceptance criteria');
      expect(md).toContain('**1. Model picker on the roleplay**');
      expect(md).toContain(
        'Acceptance criteria:\n\n- An admin can pick one of 3 models for a roleplay, and the choice saves within 2 seconds.',
      );
      expect(md).toContain(
        '- The NGO pays for the model it picks. How to check: Ask two NGOs who pays for model use.',
      );
      expect(md).toContain('**What the Hub searched**');
      expect(md).toContain(
        '**Who is affected.** Admins who set up roleplays for NGOs.',
      );
    });

    it('the service writes a new-shape version in the new layout, from the research it reads', async () => {
      const writer = new FakeWriter([JSON.stringify(newShape)]);
      const w = world(writer);
      w.store.research = async () => ({
        findings: [finding({})],
        steps: [step({})],
      });
      await w.service.read(OWNER, 'OPP-0999');
      await w.settle();
      const view = await w.service.read(OWNER, 'OPP-0999');
      expect(view.sections.map((s) => s.key)).toEqual([
        'summary',
        'problem',
        'users',
        'existing',
        'goal',
        'scope',
        'userStory',
        'requirements',
        'assumptions',
        'success',
        'evidence',
        'openQuestions',
      ]);
      expect(view.version?.content.existing?.searched).toEqual([
        'Searched the code: 3 files',
      ]);
      expect(writer.calls[0].facts).toMatch(/for: existing/);
      expect(writer.calls[0].sections).toMatch(/users, existing/);
      expect(view.markdown).toContain('## What already exists');
      // A section of the new layout can be edited as Markdown, and the layout carries.
      const edited = await w.service.editSection(
        OWNER,
        'OPP-0999',
        'requirements',
        {
          markdown: '**1. Model picker**\n\n- It saves.',
          baseVersion: 1,
        },
      );
      expect(edited.version?.edits.requirements?.markdown).toContain(
        'Model picker',
      );
      expect(edited.sections.map((s) => s.key)).toContain('assumptions');
      expect(edited.markdown).toContain('**1. Model picker**');
    });

    it('an old-shape answer, and a version stored before 10t, read exactly as before', async () => {
      const writer = new FakeWriter([good]);
      const w = world(writer);
      await w.service.read(OWNER, 'OPP-0999');
      await w.settle();
      const view = await w.service.read(OWNER, 'OPP-0999');
      expect(view.sections.map((s) => s.key)).toEqual([
        'summary',
        'problem',
        'goal',
        'scope',
        'userStory',
        'acceptance',
        'success',
        'evidence',
        'openQuestions',
      ]);
      expect(w.store.rows[0].body?.layout).toBeUndefined();
      expect(view.version?.content.problem?.who?.text).toMatch(
        /Hindi and Kannada/,
      );
      // A section the old version doesn't have can't be edited into it.
      await expect(
        w.service.editSection(OWNER, 'OPP-0999', 'users', {
          markdown: 'Admins.',
          baseVersion: 1,
        }),
      ).rejects.toThrow('That section is not in the PRD.');
      // A stored body from 10p, as it is in prod: same sections, same Markdown as 10p wrote.
      const stored: PrdDocBody = {
        content: {
          summary: {
            text: 'Learners in Hindi get weaker roleplays.',
            sources: [],
          },
          problem: null,
          goal: null,
          scope: null,
          userStory: null,
          acceptance: [{ text: 'An admin can pick a model.', sources: [] }],
          success: null,
          evidence: null,
          openQuestions: null,
        },
        sources: {},
        evidenceToGather: [],
        checks: 2,
        pieces: 1,
      };
      expect(
        prdDocumentMarkdown({
          code: 'OPP-0999',
          title: 'Integrate OpenRouter',
          version: 1,
          writtenAt: D10,
          viewerId: OWNER,
          body: stored,
        }),
      ).toBe(
        '# OPP-0999 · Integrate OpenRouter\n\nPRD, version 1 (10 Dec).\n\n## Summary\n\nLearners in Hindi get weaker roleplays.\n\n## Acceptance criteria\n\n1. An admin can pick a model.\n\nWritten from 2 checks across 1 sections.\n',
      );
    });

    it('feeds the acceptance criteria check to Requirements, and who it affects to Users', () => {
      expect(PRD_SECTION_OF_CHECK.acceptance_criteria).toBe('requirements');
      expect(PRD_SECTION_OF_CHECK.who_it_affects).toBe('users');
      expect(sectionsToWrite([piece('prd')], false, [])).toEqual([
        'summary',
        'problem',
        'users',
        'existing',
        'scope',
        'userStory',
        'requirements',
        'acceptance',
        'assumptions',
        'success',
        'evidence',
        'openQuestions',
      ]);
    });

    it('the writer prompt asks for the new sections and never for "nothing exists"', () => {
      const prompt = readFileSync(
        join(__dirname, '../../prompts/product_hub/prd_writer.txt'),
        'utf8',
      );
      for (const k of [
        '"users"',
        '"existing"',
        '"requirements"',
        '"assumptions"',
      ])
        expect(prompt).toContain(k);
      expect(prompt).toMatch(/Only from facts marked TAKEN AS TRUE/);
      expect(prompt).toMatch(/Never write that something does not exist/);
      for (const f of ['interview_researcher.txt', 'prd_researcher.txt']) {
        const r = readFileSync(
          join(__dirname, `../../prompts/product_hub/${f}`),
          'utf8',
        );
        expect(r).toMatch(/Record what Ally already has in this area/);
        expect(r).toMatch(/Finding nothing is not proof that nothing is there/);
      }
    });
  });
  describe('the build half, drafted after the writer (12-15)', () => {
    class PlanningWriter extends FakeWriter {
      plans: PrdBuildPlanCall[] = [];
      constructor(
        answers: (string | Error)[],
        private readonly planAnswer: string | Error,
      ) {
        super(answers);
      }
      async plan(call: PrdBuildPlanCall): Promise<PrdWriterAnswer> {
        this.plans.push(call);
        if (this.planAnswer instanceof Error) throw this.planAnswer;
        return {
          text: this.planAnswer,
          model: 'gemini-2.5-flash',
          inputTokens: 800,
          outputTokens: 400,
          costUsd: 0.001,
        };
      }
    }
    // The writer in the new layout, with no requirements: nothing settled one.
    const newLayout = JSON.stringify({
      ...JSON.parse(good),
      users: { who: { text: 'Admins who set up roleplays.', facts: ['F1'] } },
      requirements: [],
    });
    const plan = JSON.stringify({
      requirements: [
        {
          title: 'Pick a model per roleplay',
          text: {
            text: 'An admin picks the model a roleplay runs on.',
            facts: ['F1'],
          },
          acceptance: [
            {
              text: 'An admin opens a roleplay and sees the model picker.',
              facts: [],
            },
            { text: 'About 70% of admins finish setup.', facts: [] },
          ],
        },
      ],
      configuration: [
        {
          text: 'It ships behind a feature toggle that only super admins can turn on.',
          facts: [],
        },
      ],
      dependsOn: [
        {
          text: 'The model router must list the models an admin may pick.',
          facts: [],
        },
      ],
      alternatives: [
        {
          text: 'One model for every roleplay was dropped as too rigid.',
          facts: [],
        },
      ],
      reach: { text: 'Every admin who sets up roleplays.', facts: ['F1'] },
    });

    it('fills the build half the writer left empty, marked as proposed, with numbers checked', async () => {
      const writer = new PlanningWriter([newLayout], plan);
      const w = world(writer);
      await w.service.read(OWNER, 'OPP-0999');
      await w.settle();
      const view = await w.service.read(OWNER, 'OPP-0999');
      const c = view.version!.content;
      expect(c.requirements?.[0].title).toBe('Pick a model per roleplay');
      // A criterion with a number not in the facts is dropped, the rest kept.
      expect(c.requirements?.[0].acceptance.map((a) => a.text)).toEqual([
        'An admin opens a roleplay and sees the model picker.',
      ]);
      expect(c.configuration?.[0].text).toMatch(/feature toggle/);
      expect(c.dependsOn).toHaveLength(1);
      expect(c.alternatives).toHaveLength(1);
      expect(c.reach?.text).toBe('Every admin who sets up roleplays.');
      expect(w.store.rows[0].body?.proposed?.sort()).toEqual(
        [
          'alternatives',
          'configuration',
          'dependsOn',
          'reach',
          'requirements',
        ].sort(),
      );
      // The planner read the written PRD and the same facts.
      expect(writer.plans[0].prd).toContain('## Summary');
      expect(writer.plans[0].facts).toContain('F1');
      // The sections show, in the old Roadmap PRD's order, each with its proposed line.
      expect(view.sections.map((s) => s.key)).toEqual(
        expect.arrayContaining([
          'reach',
          'configuration',
          'dependsOn',
          'alternatives',
        ]),
      );
      expect(view.markdown).toContain('## Settings and toggles');
      expect(view.markdown).toContain(`_${PROPOSED_LINE}_`);
    });

    it('keeps requirements the writer joined from facts: the planner then drafts only the rest', () => {
      const none: WriterInput = {
        facts: [],
        title: '',
        write: [],
        sources: {},
        decision: null,
        betStatement: null,
        evidenceToGather: [],
        checks: 0,
        pieces: 0,
      };
      const out = readBuildPlan(plan, none, false);
      expect(out.content.requirements).toBeUndefined();
      expect(out.wrote).toEqual([
        'configuration',
        'dependsOn',
        'alternatives',
        'reach',
      ]);
      expect(readBuildPlan(plan, none, true).wrote).toContain('requirements');
    });

    it('a planner that fails leaves the PRD as the writer wrote it', async () => {
      const writer = new PlanningWriter(
        [newLayout],
        new Error('Gemini is down'),
      );
      const w = world(writer);
      await w.service.read(OWNER, 'OPP-0999');
      await w.settle();
      const view = await w.service.read(OWNER, 'OPP-0999');
      expect(view.status).toBe('ready');
      expect(view.version!.content.configuration ?? null).toBeNull();
      expect(view.sections.map((s) => s.key)).not.toContain('configuration');
      expect(w.store.rows[0].body?.proposed).toBeUndefined();
    });

    it('an old-layout pass drafts nothing, and a writer without a planner works as before', async () => {
      const old = new PlanningWriter([good], plan);
      const w = world(old);
      await w.service.read(OWNER, 'OPP-0999');
      await w.settle();
      expect(old.plans).toHaveLength(0);
      const plain = new FakeWriter([newLayout]);
      const w2 = world(plain);
      await w2.service.read(OWNER, 'OPP-0999');
      await w2.settle();
      expect((await w2.service.read(OWNER, 'OPP-0999')).status).toBe('ready');
    });

    it('the build plan prompt asks for every part, and never for invented numbers', () => {
      const prompt = readFileSync(
        join(__dirname, '../../prompts/product_hub/prd_build_plan.txt'),
        'utf8',
      );
      for (const k of [
        '"requirements"',
        '"configuration"',
        '"dependsOn"',
        '"alternatives"',
        '"reach"',
      ])
        expect(prompt).toContain(k);
      expect(prompt).toMatch(
        /Every number you write must already be in the facts/,
      );
      expect(
        readBuildPlan(
          'not json',
          {
            facts: [],
            title: '',
            write: [],
            sources: {},
            decision: null,
            betStatement: null,
            evidenceToGather: [],
            checks: 0,
            pieces: 0,
          },
          true,
        ).problems,
      ).toEqual(['the answer was not JSON']);
    });
  });

  describe('the draft PRD, written from research at once (HP11)', () => {
    const open = [
      piece('idea', { state: 'open', lockedAt: null }),
      piece('strategy', { state: 'open', lockedAt: null }),
    ];
    const research = [
      ev({
        grade: 'partly_met',
        kind: 'source',
        quote: 'Supervisors build funder reports by hand.',
      }),
      ev({
        grade: 'partly_met',
        criterionKey: 'pain_or_gain',
        quote: 'It takes hours each month.',
      }),
    ];

    it('counts research that partly met an open piece, so the first draft needs no answer', () => {
      expect(draftHasMaterial(draftBasisOf(open, research))).toBe(true);
      expect(draftHasMaterial(draftBasisOf(open, []))).toBe(false);
      expect(
        draftHasMaterial(
          draftBasisOf(open, [ev({ grade: 'missing', quote: 'Nothing.' })]),
        ),
      ).toBe(false);
    });

    it('the draft writer gets it; a locked piece and the final PRD still take met evidence only', () => {
      const texts = (pieces: DocPiece[], includeOpen: boolean) =>
        writerInput({
          title: 'Export attempt history',
          pieces,
          criteria,
          evidence: research,
          answers: [],
          statements: [],
          write: ['problem'],
          includeOpen,
        }).facts.map((f) => f.text);
      expect(texts(open, true)).toEqual(
        expect.arrayContaining([
          'Supervisors build funder reports by hand.',
          'It takes hours each month.',
        ]),
      );
      expect(texts(open, false)).toEqual([]);
      expect(texts([piece('idea'), piece('strategy')], true)).toEqual([]);
    });
  });
});
