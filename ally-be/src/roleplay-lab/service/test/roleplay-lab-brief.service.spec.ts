import {
  BadGatewayException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import {
  RoleplayLabBriefService,
  microSkillNames,
  parseBrief,
  takenNames,
} from '../roleplay-lab-brief.service';
import { RoleplayLabService } from '../roleplay-lab.service';

const SKILLS_DOC = [
  '# Micro skills',
  '## MS-01 Listening presence',
  '| `MS-01.U1` | Unhelpful | Does other things |',
  '## MS-02 Talking with the person',
  '## Lessons',
].join('\n');

function setup(answer: string, ingredients?: () => Promise<unknown>) {
  const lab = {
    ingredients: jest.fn(
      ingredients ??
        (async () => ({
          groups: [],
          ingredients: [
            {
              code: 'ING-001',
              doc: SKILLS_DOC,
              usedBy: [{ title: 'Priya, the night before a mock test' }],
            },
          ],
        })),
    ),
  };
  const prompts = {
    getPromptByCode: jest.fn(
      async () => 'Idea: {{idea}}\nSkills:\n{{skills}}\nTaken: {{existing}}',
    ),
  };
  const llm = {
    complete: jest.fn<Promise<{ text: string }>, [Record<string, unknown>]>(
      async () => ({ text: answer }),
    ),
  };
  const service = new RoleplayLabBriefService(
    lab as unknown as RoleplayLabService,
    prompts as unknown as PromptSharedService,
    llm as unknown as LlmCompletionService,
  );
  return { service, llm };
}

describe('RoleplayLabBriefService', () => {
  it('reads the micro skills from their doc headings', () => {
    expect(microSkillNames(SKILLS_DOC)).toEqual([
      'MS-01 Listening presence',
      'MS-02 Talking with the person',
    ]);
  });

  it('takes the first names from roleplay titles', () => {
    expect(
      takenNames([
        'Priya, the night before a mock test',
        'Priya, again',
        'Fatima, awake at 3am',
        'A widow in Chennai',
      ]),
    ).toEqual(['Priya', 'Fatima']);
  });

  it('writes a brief from the idea, naming the real micro skills', async () => {
    const { service, llm } = setup(
      '```json\n{"title": "Anjali, who can\'t sleep", "brief": "Who calls and why: ..."}\n```',
    );
    await expect(
      service.write('  a teacher who cannot sleep '),
    ).resolves.toEqual({
      title: "Anjali, who can't sleep",
      brief: 'Who calls and why: ...',
    });
    const request = llm.complete.mock.calls[0][0] as { system: string };
    expect(request).toMatchObject({
      taskId: 'roleplay-lab-brief-writer',
      task: LlmTask.ROLEPLAY_LAB_BRIEF,
      promptCode: 'roleplay_lab_brief_writer',
      jsonMode: true,
    });
    expect(request.system).toContain('Idea: a teacher who cannot sleep');
    expect(request.system).toContain('MS-02 Talking with the person');
    expect(request.system).toContain('Priya');
  });

  it('still writes a brief when the worker cannot list the skills', async () => {
    const { service, llm } = setup('{"title": "T", "brief": "B"}', async () => {
      throw new ServiceUnavailableException();
    });
    await expect(service.write('an idea')).resolves.toEqual({
      title: 'T',
      brief: 'B',
    });
    expect(llm.complete).toHaveBeenCalledTimes(1);
  });

  it('says so when the answer is not a brief', async () => {
    const { service } = setup('Sorry, I cannot help with that.');
    await expect(service.write('an idea')).rejects.toBeInstanceOf(
      BadGatewayException,
    );
    expect(parseBrief('{"title": "T", "brief": "  "}')).toBeNull();
  });
});
