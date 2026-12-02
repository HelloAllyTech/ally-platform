import { BadRequestException, NotFoundException } from '@nestjs/common';
import { TEMPLATES } from '../../../chatbot/templates/templates';
import { ANSWERED_LATER_KEY, TemplateService } from '../template.service';

/**
 * UX3 (U2): "Answer it" on a skipped question saves a written answer, marks it answered later
 * and adds what it says to the notes, as setup does. Other kinds stay in their own settings.
 */
const supporters = TEMPLATES.find((t) => t.id === 'supporters')!;

const setup = (answers: Record<string, unknown> = {}) => {
  const install = {
    id: 'install-1',
    chatbotId: 'bot-1',
    templateId: 'supporters',
    setupAnswers: { ...answers },
  };
  const repo = {
    findOne: jest.fn(async () => install),
    save: jest.fn(async (row: unknown) => row),
  };
  const draft = {
    id: 'draft-1',
    draftConfig: { ownerNotes: 'Open daily.' },
    source: {},
  };
  const drafts = {
    findById: jest.fn(async () => draft),
    update: jest.fn(async (d: object, patch: object) => ({ ...d, ...patch })),
  };
  const publish = { ownerNotes: jest.fn(async () => 'notes-doc') };
  const dataSource = {
    getRepository: () => repo,
    query: jest.fn(async () => [{ id: 'draft-1' }]),
  };
  const service = new TemplateService(
    dataSource as never,
    { assert: jest.fn(async () => ({})) } as never,
    {} as never,
    {} as never,
    drafts as never,
    publish as never,
    {
      byId: jest.fn(async () => ({ template: supporters, version: 1 })),
    } as never,
  );
  return { service, install, repo, drafts, publish };
};

describe('TemplateService.answerLater', () => {
  it('saves a written answer as typed, marks it answered later and adds it to the notes', async () => {
    const { service, install, drafts, publish } = setup({ give: '' });
    await service.answerLater('bot-1', 'tax', '  Money gifts get 80G.  ');
    expect(install.setupAnswers).toMatchObject({
      tax: 'Money gifts get 80G.',
      [ANSWERED_LATER_KEY]: ['tax'],
    });
    const config = (drafts.update.mock.calls[0] as unknown[])[1] as {
      draftConfig: { ownerNotes: string };
    };
    expect(config.draftConfig.ownerNotes).toContain('Open daily.');
    expect(config.draftConfig.ownerNotes).toContain('Money gifts get 80G.');
    expect(publish.ownerNotes).toHaveBeenCalledTimes(1);
  });

  it('answering again keeps one mark', async () => {
    const { service, install } = setup({
      tax: 'Old',
      [ANSWERED_LATER_KEY]: ['tax'],
    });
    await service.answerLater('bot-1', 'tax', 'New');
    expect(install.setupAnswers[ANSWERED_LATER_KEY]).toEqual(['tax']);
  });

  it('refuses an empty answer, an unknown question, and kinds that have their own settings', async () => {
    const { service, repo } = setup();
    await expect(service.answerLater('bot-1', 'tax', '   ')).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.answerLater('bot-1', 'nope', 'x')).rejects.toThrow(
      NotFoundException,
    );
    const other = supporters.setup.find(
      (q) => q.kind !== 'text' && q.kind !== 'long_text',
    );
    if (other) {
      await expect(
        service.answerLater('bot-1', other.key, 'x'),
      ).rejects.toThrow(BadRequestException);
    }
    expect(repo.save).not.toHaveBeenCalled();
  });
});
