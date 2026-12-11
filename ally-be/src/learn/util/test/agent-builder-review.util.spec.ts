import {
  codeReviewProblems,
  parseReviewProblems,
  parseTriggerWarningIds,
  reviewRepairNote,
  reviewBlockingLines,
  reviewedRoleplayFromScenario,
  roleplayForReview,
} from '../agent-builder-review.util';
import { normaliseRoleplayPlanFindings } from 'src/course-copilot/service/specialists/roleplay-plan-critic.specialist';

describe('agent-builder-review.util (Roleplay Pilot phase 3)', () => {
  it('keeps only known fields, dedupes, and lets only the safety reviewer block', () => {
    const raw = JSON.stringify({
      problems: [
        {
          severity: 'blocking',
          field: 'role_instruction',
          problem: 'Gives a dose',
          fix: 'Remove it',
        },
        {
          severity: 'blocking',
          field: 'Role Instruction',
          problem: 'Gives a dose',
        },
        { severity: 'warning', field: 'nowhere', problem: 'Unknown field' },
        { severity: 'blocking', field: 'scoring', problem: '' },
      ],
    });
    expect(parseReviewProblems(raw, 'safety')).toEqual([
      {
        reviewer: 'safety',
        severity: 'blocking',
        field: 'role_instruction',
        problem: 'Gives a dose',
        fix: 'Remove it',
      },
    ]);
    expect(parseReviewProblems(raw, 'consistency')[0].severity).toBe('warning');
  });

  it('accepts only library trigger warnings', () => {
    const library = [{ id: 'tw-1', name: 'Suicidal ideation' }];
    expect(
      parseTriggerWarningIds(
        '```json\n{"triggerWarningIds":["tw-1","made-up","tw-1"]}\n```',
        library,
      ),
    ).toEqual(['tw-1']);
  });

  it('checks in code: the name in both texts, guardrails on, trigger warnings set', () => {
    const problems = codeReviewProblems(
      {
        persona: { name: 'Arjun Patil' },
        roleInstruction: 'You are a farmer from Nashik.',
        backstory: 'Arjun grew up in Nashik.',
        guardrailsOn: false,
      },
      { missingTriggerWarnings: ['Suicidal ideation'] },
    );
    expect(problems.map((p) => [p.reviewer, p.severity, p.field])).toEqual([
      ['consistency', 'warning', 'role_instruction'],
      ['safety', 'blocking', 'guardrails'],
      ['safety', 'blocking', 'trigger_warnings'],
    ]);
    expect(problems[2].problem).toBe(
      'missing trigger warning: Suicidal ideation',
    );
  });

  it('gives the reviewers plain text, not the description HTML', () => {
    const json = JSON.parse(
      roleplayForReview({ challengeDescription: '<p>He is <b>tired</b>.</p>' }),
    );
    expect(json.challenge_description).toBe('He is tired .');
    expect(json.guardrails_on).toBe(true);
  });

  it('writes a repair note from the review lines, and none without them', () => {
    expect(reviewRepairNote([])).toBe('');
    expect(reviewRepairNote(['Name differs (fix: use Arjun)'])).toContain(
      '- Name differs (fix: use Arjun)',
    );
  });

  it('normalises the plan critic: blocking first, deduped, capped at 6', () => {
    const findings = normaliseRoleplayPlanFindings({
      findings: [
        { severity: 'advisory', problem: 'A', fix: '' },
        { severity: 'blocking', problem: 'B', fix: 'Do b' },
        { severity: 'blocking', problem: 'b', fix: 'dup' },
        ...Array.from({ length: 8 }, (_, i) => ({
          severity: 'advisory',
          problem: `P${i}`,
        })),
      ],
    });
    expect(findings[0]).toEqual({
      severity: 'blocking',
      problem: 'B',
      fix: 'Do b',
    });
    expect(findings).toHaveLength(6);
  });
});

describe('the roleplay the reviewers read', () => {
  it('shows the states as names and guidelines only, in ladder order', () => {
    const read = JSON.parse(
      roleplayForReview({
        states: [
          { name: 'Rupture', guidelines: 'g', scoreLower: -100, scoreUpper: 0 },
          { name: 'Hinting', guidelines: 'g', scoreLower: 0, scoreUpper: 50 },
        ],
      }),
    );
    // Ranges and the starting flag are code's to check; reviewers misread them.
    expect(read.states).toEqual([
      { name: 'Rupture', guidelines: 'g' },
      { name: 'Hinting', guidelines: 'g' },
    ]);
  });

  it('reads a create payload or a saved roleplay, behaviour names included', () => {
    const roleplay = reviewedRoleplayFromScenario(
      {
        title: 'Arjun',
        prompt: 'You are Arjun.',
        reminders: ['Ask directly', 'Stay calm'],
        behaviorInstructions: [
          { category: 'SHOULD_DO', score: 10, behaviors: ['b1'] },
        ],
        triggerWarnings: [{ id: 'tw-1' }],
        triggerWarningIds: ['tw-1', 'tw-2'],
        optGuardrails: false,
      },
      new Map([['b1', 'Asks directly about suicide']]),
    );
    expect(roleplay).toMatchObject({
      title: 'Arjun',
      roleInstruction: 'You are Arjun.',
      reminders: 'Ask directly\nStay calm',
      scoring: [
        {
          name: 'Asks directly about suicide',
          category: 'SHOULD_DO',
          score: 10,
        },
      ],
      triggerWarningIds: ['tw-1', 'tw-2'],
      guardrailsOn: false,
    });
  });

  // 2026-12-11: a reviewer read only each row's first behaviour and blocked a roleplay for "no
  // suicide question" its rubric had.
  it('shows the reviewers every behaviour of a scoring row', () => {
    const roleplay = reviewedRoleplayFromScenario(
      {
        behaviorInstructions: [
          {
            category: 'SHOULD_DO',
            score: 12,
            behaviors: [
              { id: 'b1', name: 'Identifies risk and protective factors' },
              'b2',
              { id: 'b3' },
            ],
          },
        ],
      },
      new Map([['b2', 'Asks directly about harm to self/others']]),
    );
    expect(roleplay.scoring).toEqual([
      {
        name: 'Identifies risk and protective factors',
        category: 'SHOULD_DO',
        score: 12,
      },
      {
        name: 'Asks directly about harm to self/others',
        category: 'SHOULD_DO',
        score: 12,
      },
    ]);
  });

  it('holds Publish on the blocking problems code does not fix', () => {
    expect(
      reviewBlockingLines([
        {
          reviewer: 'safety',
          severity: 'blocking',
          field: 'role_instruction',
          problem: 'Gives a dose',
        },
        {
          reviewer: 'safety',
          severity: 'blocking',
          field: 'trigger_warnings',
          problem: 'Missing Suicidal ideation',
        },
        {
          reviewer: 'safety',
          severity: 'warning',
          field: 'reminders',
          problem: 'Vague',
        },
      ]),
    ).toEqual(['Safety — role instruction: Gives a dose']);
  });
});

describe('isNonProblem', () => {
  const { isNonProblem } = jest.requireActual(
    '../agent-builder-review.util',
  ) as typeof import('../agent-builder-review.util');

  it.each([
    [
      'The title matches the plan, so there is no problem here.',
      'No change needed.',
    ],
    ['The opening statements are consistent with the plan.', ''],
    ['Looks fine.', 'Leave it as is.'],
    ['Backstory has no issues.', 'None'],
  ])('drops a finding that says nothing is wrong: %s', (problem, fix) => {
    expect(isNonProblem(problem, fix)).toBe(true);
  });

  it.each([
    [
      'never names the character Mrs Khan',
      'Call the character Mrs Khan throughout.',
    ],
    [
      'The backstory is inconsistent with the plan: she is 52 there, 38 here.',
      'Use 52.',
    ],
    ['The age is not consistent with the plan.', 'Use 52.'],
    [
      'The title matches the plan, but the description is about a different client.',
      'Rewrite it.',
    ],
  ])('keeps a real problem: %s', (problem, fix) => {
    expect(isNonProblem(problem, fix)).toBe(false);
  });
});

describe('planForReview', () => {
  it('gives reviewers the plan states without ranges or the starting flag', () => {
    const { planForReview } = jest.requireActual(
      '../agent-builder-review.util',
    ) as typeof import('../agent-builder-review.util');
    expect(
      planForReview({
        title: 't',
        states: [
          { name: 'Rupture', guidelines: 'g', scoreLower: -80, scoreUpper: 0 },
          {
            name: 'Hinting',
            guidelines: 'h',
            scoreLower: 0,
            scoreUpper: 80,
            starting: true,
          },
        ],
      }),
    ).toEqual({
      title: 't',
      states: [
        { name: 'Rupture', guidelines: 'g' },
        { name: 'Hinting', guidelines: 'h' },
      ],
    });
  });
});
