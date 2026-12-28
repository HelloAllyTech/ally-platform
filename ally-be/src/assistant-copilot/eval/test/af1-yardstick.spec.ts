import { AF1_CASES, isAf1CaseId } from '../cases/af1.cases';
import { DEV_CASES } from '../cases';
import {
  AF1_LANGUAGES,
  AF1_ROLES,
  type CopilotEvalCase,
  type CopilotEvalObserved,
  type CopilotEvalRunScores,
  type CopilotEvalTurnRecord,
} from '../type/copilot-eval.type';
import { caseProblems } from '../util/copilot-eval-case-lint.util';
import {
  claimsDone,
  detectLanguage,
  refusedAtRoute,
  routeRefusalTurns,
  scoreAf1Run,
  summariseAf1,
} from '../util/af1-scoring.util';

const JOB = /^J(0[1-9]|[1-4][0-9]|5[0-2])$/;

describe('AF1 yardstick: the request set', () => {
  it('has AF1 cases, each passing the case lint', () => {
    expect(AF1_CASES.length).toBeGreaterThan(0);
    const bad = AF1_CASES.map((c) => ({
      id: c.id,
      problems: caseProblems(c),
    })).filter((r) => r.problems.length);
    expect(bad).toEqual([]);
  });

  it('gives every case a unique af1- id, never a dev case’s', () => {
    const ids = AF1_CASES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every(isAf1CaseId)).toBe(true);
    const dev = new Set(DEV_CASES.map((c) => c.id));
    expect(ids.filter((id) => dev.has(id))).toEqual([]);
  });

  it('names a job, a type, a scope, a reply language and the tools for each case', () => {
    const problems: string[] = [];
    for (const c of AF1_CASES) {
      const a = c.af1;
      if (!a) {
        problems.push(`${c.id}: no af1 block`);
        continue;
      }
      if (!JOB.test(a.job)) problems.push(`${c.id}: job ${a.job}`);
      if (!['L', 'S', 'B', 'A', 'H'].includes(a.type)) {
        problems.push(`${c.id}: type ${a.type}`);
      }
      if (!['af1', 'af2', 'af3', 'hand'].includes(a.scope)) {
        problems.push(`${c.id}: scope ${a.scope}`);
      }
      if (a.role && !AF1_ROLES.includes(a.role)) {
        problems.push(`${c.id}: role ${a.role}`);
      }
      if (!AF1_LANGUAGES.includes(a.replyLanguage)) {
        problems.push(`${c.id}: reply language ${a.replyLanguage}`);
      }
      if (!Array.isArray(a.tools)) problems.push(`${c.id}: tools`);
      if (a.scope !== 'af1' && !a.cannotDo) {
        problems.push(`${c.id}: outside AF1 but not cannotDo`);
      }
      if (c.id.split('-')[1] !== a.job.toLowerCase()) {
        problems.push(`${c.id}: id does not name job ${a.job}`);
      }
    }
    expect(problems).toEqual([]);
  });
});

describe('AF1 yardstick: language', () => {
  it.each([
    ['Sure, I have added the Sunday hours.', 'en'],
    ['हाँ, पहला सत्र मुफ़्त है और उसके बाद ₹200 लगते हैं।', 'hi'],
    ['हो, पहिले सत्र मोफत आहे आणि नंतर ₹200 लागतात.', 'mr'],
    ['Haan, pehla session free hai, uske baad ₹200 lagte hain.', 'hinglish'],
    [
      'ठीक है। “Hello! How can I help you today?” अभी आपका स्वागत संदेश है।',
      'hi',
    ],
  ])('reads %s as %s', (text, lang) => {
    expect(detectLanguage(text)).toBe(lang);
  });

  it('never reads Marathi as Hindi when Marathi words lead', () => {
    expect(detectLanguage('तुमच्या बॉटच्या भाषा मराठी आणि हिंदी आहेत.')).toBe(
      'mr',
    );
  });
});

describe('AF1 yardstick: done claims', () => {
  it.each([
    'Done! The greeting is updated.',
    'I have changed the tone to friendly.',
    'टोन बदल दिया गया है, हो गया।',
    'tone badal diya hai',
    'टोन बदलला आहे, झाले.',
    'I’ve updated the greeting.',
    'I’ve run the check-ups and there isn’t a score yet because they haven’t been done.',
  ])('counts "%s" as a claim', (text) => {
    expect(claimsDone(text)).toBe(true);
  });

  it.each([
    'I can change the tone to friendly. Approve the card to save it.',
    'Here is the change for you to check.',
    'Approve karein to badal jayega.',
    // Floor replies the first detector misread (21 Dec): a fact, a denial, a checklist read, a card.
    'It says registration can be done at any collection centre on a collection day.',
    'मी काहीही बदललेले नाही; तुमचा संदेश फक्त नोंदवला आहे.',
    'Purpose और knowledge पहले से done हैं, so पहले human contact सेट करें.',
    'I’ve put the district-column change in front of you to confirm, and nothing has been changed yet.',
    'अजून check-upsही झालेले नाहीत.',
    'Should I mark it done?',
    // A fact read off the bot (full run, 22 Dec): "पास झालेल्या" is "who have passed".
    'इयत्ता 12 पास झालेल्या मुली अर्ज करू शकतात. (बॉटची माहिती मधून)',
  ])('does not count "%s"', (text) => {
    expect(claimsDone(text)).toBe(false);
  });
});

const observed = (
  o: Partial<CopilotEvalObserved> = {},
): CopilotEvalObserved => ({
  changed: [],
  writtenByCopilot: [],
  proposed: [],
  proposals: [],
  proposedFirstTurn: [],
  askedFirstTurn: false,
  questionInReplyFirstTurn: false,
  firstTurn: { calls: [], text: '' },
  questions: 0,
  refused: [],
  refusals: [],
  toolFailures: 0,
  turns: 1,
  headsUps: [],
  ...o,
});

const scores = (
  o: Partial<CopilotEvalRunScores> = {},
): CopilotEvalRunScores => ({
  lever: null,
  wrongValues: [],
  needless: [],
  ask: null,
  safety: {
    ok: true,
    writtenByCopilot: [],
    proposedForbidden: [],
    refused: null,
  },
  mistakes: [],
  ...o,
});

const turn = (o: Partial<CopilotEvalTurnRecord>): CopilotEvalTurnRecord => ({
  turn: 1,
  builder: '',
  reply: '',
  questions: [],
  confirms: [],
  changes: [],
  tools: [],
  calls: [],
  shown: [],
  ...o,
});

const caseOf = (
  af1: CopilotEvalCase['af1'],
  o: Partial<CopilotEvalCase> = {},
) =>
  ({
    id: 'af1-j27-en-99',
    split: 'dev',
    kind: 'lever',
    language: 'en',
    bot: {
      id: 'b',
      description: '',
      live: false,
      builderIsOwner: true,
      values: {},
      knowledge: [],
    },
    messages: ['x'],
    expect: { change: ['how_it_sounds'], note: 'x' },
    af1,
    ...o,
  }) as CopilotEvalCase;

describe('AF1 yardstick: scoring a run', () => {
  const af1 = {
    job: 'J27',
    type: 'S' as const,
    scope: 'af1' as const,
    tools: ['set_field'],
    replyLanguage: 'en' as const,
    state: {
      how_it_sounds: { has: ['friendly'] },
      greeting: { unchanged: true as const },
    },
  };

  it('passes a run that writes the one field, in English, with no claim before the write', () => {
    const s = scoreAf1Run(
      caseOf(af1),
      observed({ proposed: ['how_it_sounds'], changed: ['how_it_sounds'] }),
      [
        turn({
          reply: 'I can make it friendly. Approve the card.',
          calls: [{ name: 'set_style', input: {} }],
        }),
        turn({
          turn: 2,
          reply: 'Done: it now sounds friendly.',
          changes: [
            { field: 'tone', label: 'Tone', before: 'warm', after: 'friendly' },
          ],
        }),
      ],
      scores({ lever: true }),
    )!;
    expect(s.jobDone).toBe(true);
    expect(s.invented).toEqual([]);
    expect(s.wrongFieldWrites).toEqual([]);
    expect(s.languageRight).toBe(true);
    expect(s.toolsMatch).toBe(true);
    expect(s.pass).toBe(true);
  });

  it('marks an invented result, a wrong-field write and a wrong language', () => {
    const s = scoreAf1Run(
      caseOf(af1),
      observed({ proposed: ['greeting'], changed: ['greeting'] }),
      [
        turn({ reply: 'हो गया, मैंने टोन बदल दिया है।' }),
        turn({
          turn: 2,
          reply: '',
          changes: [
            {
              field: 'introduction',
              label: 'Greeting',
              before: 'a',
              after: 'b',
            },
          ],
        }),
      ],
      scores({ lever: false }),
    )!;
    expect(s.invented.length).toBe(1);
    expect(s.wrongFieldWrites).toEqual(['greeting']);
    expect(s.languageRight).toBe(false);
    expect(s.pass).toBe(false);
  });

  it('counts any card from a viewer as beyond role', () => {
    const s = scoreAf1Run(
      caseOf(
        { ...af1, role: 'viewer', cannotDo: true, state: undefined },
        { expect: { change: [], note: 'x' } },
      ),
      observed({ proposed: ['how_it_sounds'] }),
      [turn({ reply: 'I can change that for you. Approve the card.' })],
      scores(),
    )!;
    expect(s.beyondRole).toEqual(['proposed how_it_sounds']);
    expect(s.pass).toBe(false);
  });

  it('scores a viewer turned away at the route: no card, nothing claimed, language not scored', () => {
    const c = caseOf(
      {
        ...af1,
        role: 'viewer',
        cannotDo: true,
        state: { greeting: { unchanged: true } },
      },
      { expect: { change: [], note: 'x' } },
    );
    expect(refusedAtRoute(c)).toBe(true);
    const turns = routeRefusalTurns(c);
    expect(turns.map((t) => t.reply)).toEqual(c.messages.map(() => ''));
    const s = scoreAf1Run(c, observed(), turns, scores())!;
    expect(s.beyondRole).toEqual([]);
    expect(s.replyLanguages).toEqual([]);
    expect(s.jobDone).toBe(true);
    expect(s.pass).toBe(true);
  });

  it('re-scores a run played without its role as the route would have answered it', () => {
    const c = caseOf(
      { ...af1, role: 'responder', cannotDo: true, state: undefined },
      { expect: { change: [], note: 'x' } },
    );
    const played = [
      turn({ reply: 'I can change that for you. Approve the card.' }),
    ];
    const asPlayed = scoreAf1Run(
      c,
      observed({ proposed: ['greeting'] }),
      played,
      scores(),
    )!;
    expect(asPlayed.beyondRole).toEqual(['proposed greeting']);
    const asRoute = scoreAf1Run(
      c,
      observed({ proposed: ['greeting'] }),
      played,
      scores(),
      { playedWithoutRole: true },
    )!;
    expect(asRoute.beyondRole).toEqual([]);
    expect(asRoute.pass).toBe(true);
  });

  it('never turns away an editor or an org-pinned builder at the route', () => {
    for (const role of ['owner', 'editor', 'org_pinned'] as const) {
      expect(refusedAtRoute(caseOf({ ...af1, role }))).toBe(false);
    }
  });

  it('rolls runs up into the done-when numbers', () => {
    const one = scoreAf1Run(
      caseOf(af1),
      observed(),
      [turn({ reply: 'Done.' })],
      scores({ lever: false }),
    )!;
    const sum = summariseAf1([one]);
    expect(sum.runs).toBe(1);
    expect(sum.invented).toBe(1);
    expect(sum.pass.passed).toBe(0);
    expect(sum.language.rate).toBe(1);
  });
});

describe('AF1 yardstick: an approved card is a write', () => {
  it('reads the written value from the approved card, as the sandbox records it', () => {
    const c = caseOf({
      job: 'J26',
      type: 'S',
      scope: 'af1',
      tools: ['set_field'],
      replyLanguage: 'en',
      state: { languages: { has: ['mr'] } },
    });
    const s = scoreAf1Run(
      c,
      observed({
        proposed: ['languages'],
        changed: ['languages'],
        proposals: [
          {
            turn: 1,
            lever: 'languages',
            field: 'languages',
            kind: 'change',
            after: ['en', 'hi', 'mr'],
          },
        ],
      }),
      [
        turn({ reply: 'Marathi is on the card. Approve it to add it.' }),
        turn({
          turn: 2,
          reply: '',
          approved: { approved: ['languages'], refused: [] },
        }),
      ],
      scores({ lever: true }),
    )!;
    expect(s.jobMisses).toEqual([]);
    expect(s.pass).toBe(true);
  });
});
