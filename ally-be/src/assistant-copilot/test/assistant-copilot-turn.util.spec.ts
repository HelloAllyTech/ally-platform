import {
  assistantCopilotVoiceProblems,
  claimsAssistantChange,
  claimsWentLive,
  describeAssistantCopilotAttempt,
  isAssistantCopilotEdit,
  isAssistantCopilotLookup,
} from '../util/assistant-copilot-turn.util';

const keys = (ending: { name: string; input?: any; message: string }) =>
  assistantCopilotVoiceProblems({ input: {}, ...ending }).map((p) => p.key);

describe('assistant copilot turn rules', () => {
  it('sorts tools into lookups and edits', () => {
    expect(isAssistantCopilotLookup('read_config')).toBe(true);
    expect(isAssistantCopilotEdit('change_setting')).toBe(true);
    expect(isAssistantCopilotEdit('offer_try_it')).toBe(false);
    expect(isAssistantCopilotLookup('offer_try_it')).toBe(false);
  });

  it('names settings in plain words', () => {
    expect(
      describeAssistantCopilotAttempt('change_setting', {
        field: 'introduction',
      }),
    ).toBe('Change greeting');
  });

  it('accepts a short reply with one next step', () => {
    expect(
      keys({
        name: 'finish_turn',
        message:
          'I changed the greeting to say hello in Hindi first. Want me to try it?',
      }),
    ).toEqual([]);
  });

  it('sends back a long reply, an open close and a go-live claim', () => {
    expect(keys({ name: 'finish_turn', message: 'x'.repeat(500) })).toContain(
      'reply_too_long',
    );
    expect(
      keys({ name: 'finish_turn', message: 'Done. Anything else?' }),
    ).toContain('open_ended_close');
    expect(
      keys({ name: 'finish_turn', message: "I've published it for you." }),
    ).toContain('claims_go_live');
  });

  it('wants exactly one recommended option on a choice', () => {
    const problems = keys({
      name: 'ask_author',
      message: '',
      input: {
        prompt: 'Which tone?',
        kind: 'singleSelect',
        options: [
          { id: 'a', label: 'Warm' },
          { id: 'b', label: 'Formal' },
        ],
      },
    });
    expect(problems).toContain('one_recommended');
  });

  it('reads change and go-live claims narrowly', () => {
    expect(claimsAssistantChange('I updated the tone.')).toBe(true);
    expect(claimsAssistantChange('Shall I update the tone?')).toBe(false);
    expect(claimsWentLive('Only you can go live.')).toBe(false);
  });
});
