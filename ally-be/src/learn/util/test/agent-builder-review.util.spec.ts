import {
  codeReviewProblems,
  parseReviewProblems,
  parseTriggerWarningIds,
  reviewRepairNote,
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
