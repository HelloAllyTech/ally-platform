import { AgentBuilderField } from '../../enum/agent-builder-field.enum';
import {
  agentBuilderLimitNote,
  agentBuilderRepairNote,
  betterAgentBuilderAnswer,
  checkAgentBuilderField,
  endsOnSentence,
} from '../agent-builder-field-check.util';
import {
  roleInstructionBodyBudget,
  shortenHtmlAtBlock,
  withPlanMoments,
} from '../approved-plan.util';

const sentence = (n: number) => `${'word '.repeat(Math.ceil(n / 5)).trim()}.`;

describe('checkAgentBuilderField', () => {
  it('passes a complete role instruction', () => {
    expect(
      checkAgentBuilderField(AgentBuilderField.ROLE_INSTRUCTION, sentence(400)),
    ).toEqual([]);
  });

  it('flags text that is cut off, too long or too short', () => {
    const cut = `${sentence(400)} She keeps her eyes on the`;
    expect(
      checkAgentBuilderField(AgentBuilderField.ROLE_INSTRUCTION, cut),
    ).toEqual(['ends mid-sentence']);
    expect(
      checkAgentBuilderField(AgentBuilderField.BACKSTORY, sentence(2600))[0],
    ).toMatch(/over the 2500-character limit/);
    expect(
      checkAgentBuilderField(AgentBuilderField.BACKSTORY, 'Short.'),
    ).toEqual(['only 6 characters, too short to be useful']);
    expect(checkAgentBuilderField(AgentBuilderField.TITLE, '  ')).toEqual([
      'empty',
    ]);
  });

  it('holds the role instruction to the budget it is given', () => {
    expect(
      checkAgentBuilderField(
        AgentBuilderField.ROLE_INSTRUCTION,
        sentence(900),
        {
          maxChars: 800,
        },
      )[0],
    ).toMatch(/over the 800-character limit/);
  });

  it('reads the challenge description as text, not HTML', () => {
    const html = `<p>${sentence(100)}</p>`;
    expect(
      checkAgentBuilderField(AgentBuilderField.CHALLENGE_DESCRIPTION, html),
    ).toEqual([]);
  });

  it('checks the persona, counts and lists', () => {
    expect(
      checkAgentBuilderField(AgentBuilderField.PERSONA, {
        name: 'Meera',
        age: 'thirties',
      }),
    ).toEqual([
      'missing gender, profession',
      'age "thirties" is not a number of years',
    ]);
    expect(
      checkAgentBuilderField(
        AgentBuilderField.KNOWLEDGE_SOURCES,
        [{ title: 'A', content: 'x' }, { title: 'B' }],
        { numKnowledgeSources: 3 },
      ),
    ).toEqual(['1 of 3 knowledge sources']);
    expect(
      checkAgentBuilderField(AgentBuilderField.OPENING_STATEMENTS, 'Hi\nHello'),
    ).toEqual(['2 of at least 3 lines']);
    expect(
      checkAgentBuilderField(AgentBuilderField.ALLOWED_FILLER_WORDS, ['um']),
    ).toEqual(['1 of at least 3']);
    expect(
      checkAgentBuilderField(AgentBuilderField.STATES, [
        { name: 'Guarded', guidelines: 'g' },
      ]),
    ).toEqual(['1 usable states, needs 3']);
  });

  it('passes fields it has no rule for', () => {
    expect(
      checkAgentBuilderField(AgentBuilderField.LANGUAGE_VOICES, []),
    ).toEqual([]);
  });
});

describe('notes and choosing an answer', () => {
  it('tells the writer its limit, and what to fix on a repair', () => {
    expect(agentBuilderLimitNote(AgentBuilderField.BACKSTORY)).toMatch(
      /at most 2500 characters/,
    );
    expect(agentBuilderLimitNote(AgentBuilderField.REMINDERS)).toBe('');
    expect(
      agentBuilderRepairNote(
        AgentBuilderField.ROLE_INSTRUCTION,
        ['ends mid-sentence'],
        {
          maxChars: 900,
        },
      ),
    ).toMatch(/rejected: ends mid-sentence.*within 900 characters/);
    expect(agentBuilderLimitNote(AgentBuilderField.ROLE_INSTRUCTION)).toMatch(
      /replaces any other length/,
    );
  });

  it('says by how much a too-long answer was over', () => {
    expect(
      agentBuilderRepairNote(
        AgentBuilderField.ROLE_INSTRUCTION,
        ['1166 characters, over the 683-character limit'],
        { maxChars: 683 },
        'x'.repeat(1166),
      ),
    ).toMatch(
      /It was 1166 characters, 483 too many: write about 58% of that length/,
    );
  });

  it('keeps the answer with fewer problems, the first on a tie', () => {
    const a = { value: 'a', problems: ['x'] };
    expect(
      betterAgentBuilderAnswer(a, { value: 'b', problems: [] }).value,
    ).toBe('b');
    expect(
      betterAgentBuilderAnswer(a, { value: 'b', problems: ['y'] }).value,
    ).toBe('a');
    expect(betterAgentBuilderAnswer(a, undefined).value).toBe('a');
  });

  it('recognises a finished sentence', () => {
    expect(endsOnSentence('She stops.')).toBe(true);
    expect(endsOnSentence('"I can\'t."')).toBe(true);
    expect(endsOnSentence('She stops and')).toBe(false);
  });
});

describe('roleInstructionBodyBudget', () => {
  it('leaves room so withPlanMoments keeps a body within budget whole', () => {
    const moments = [
      'She admits she has not slept for a week (opportunity to reflect feelings)',
      'She asks whether she is going mad',
    ];
    const temptations = ['Jump to advice about sleep hygiene'];
    const budget = roleInstructionBodyBudget(moments, temptations);
    expect(budget).toBeGreaterThan(900);
    expect(budget).toBeLessThan(1500);
    const body = sentence(budget - 10);
    const out = withPlanMoments(body, moments, temptations);
    expect(out.startsWith(body)).toBe(true);
    expect(out.length).toBeLessThanOrEqual(1500);
  });

  it('is the whole limit with no plan', () => {
    expect(roleInstructionBodyBudget([], [])).toBe(1500);
  });
});

describe('shortenHtmlAtBlock', () => {
  it('cuts the description at the last whole block that fits', () => {
    const html =
      `<p>${sentence(300)}</p><p><strong>What makes it hard</strong></p>` +
      `<ul><li>${sentence(200)}</li><li>${sentence(600)}</li></ul>`;
    const out = shortenHtmlAtBlock(html, 1000);
    expect(out.length).toBeLessThanOrEqual(1000);
    // Keeps the heading with the item that fits, and closes the list.
    expect(out.endsWith('</li></ul>')).toBe(true);
    expect(out.match(/<li>/g)).toHaveLength(1);
    expect(
      checkAgentBuilderField(AgentBuilderField.CHALLENGE_DESCRIPTION, out),
    ).toEqual([]);
  });

  it('never ends on a heading', () => {
    const html =
      `<p>${sentence(300)}</p><p><strong>What makes it hard</strong></p>` +
      `<ul><li>${sentence(900)}</li></ul>`;
    expect(shortenHtmlAtBlock(html, 1000)).toBe(`<p>${sentence(300)}</p>`);
  });

  it('leaves short HTML alone and falls back to sentences without blocks', () => {
    expect(shortenHtmlAtBlock('<p>Short.</p>', 1000)).toBe('<p>Short.</p>');
    expect(
      shortenHtmlAtBlock(`${sentence(300)} ${sentence(300)}`, 400),
    ).toMatch(/\.$/);
  });
});
