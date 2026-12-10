import {
  TEMPLATES,
  type UseCaseTemplate,
} from '../../../chatbot/templates/templates';
import { TemplateService } from '../template.service';

/** The builder-facing catalogue: each card's "About this template" and starter documents. */
describe('TemplateService.catalogue: the note and starter documents', () => {
  const ABOUT = {
    what: 'What it is.',
    who: 'Who it is for.',
    how: 'How it works.',
    science: 'The science.',
    evidence: 'practice' as const,
    sources: [{ title: 'A source', url: 'https://example.org' }],
    limits: 'What it won’t do.',
    before_live: 'Before it goes live.',
  };
  const helpline = TEMPLATES.find((t) => t.id === 'helpline')!;
  const served: UseCaseTemplate[] = [
    {
      ...helpline,
      about: ABOUT,
      documents: [
        { title: 'About us', text: 'The whole text of the document.' },
        { title: 'Opening hours', text: 'More text.' },
      ],
    },
    ...TEMPLATES.filter((t) => t.id !== 'helpline'),
  ];
  const service = new TemplateService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { all: jest.fn().mockResolvedValue(served) } as never,
  );
  const cards = async () =>
    (await service.catalogue()).groups.flatMap((g) => g.templates);

  it('carries the note as staff wrote it, and the documents’ titles but never their text', async () => {
    const card = (await cards()).find((c) => c.id === 'helpline')!;
    expect(card.about).toEqual(ABOUT);
    expect(card.documents).toEqual([
      { title: 'About us' },
      { title: 'Opening hours' },
    ]);
    expect(JSON.stringify(card)).not.toContain('The whole text');
  });

  it('sends no note and no documents for a template without them', async () => {
    const card = (await cards()).find((c) => c.id !== 'helpline')!;
    expect(card.about).toBeNull();
    expect(card.documents).toEqual([]);
  });

  it('serves the templates the registry serves', async () => {
    expect(await service.served()).toBe(served);
  });
});
