import {
  TEMPLATES,
  type UseCaseTemplate,
} from '../../../chatbot/templates/templates';
import { Industry } from '../../enum/bot-draft.enum';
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

/** The business templates were deleted (Dec 2026): nothing is shown or suggested in their place. */
describe('TemplateService.catalogue without the business templates', () => {
  const service = new TemplateService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { all: jest.fn().mockResolvedValue(TEMPLATES) } as never,
  );

  it('shows no empty “For businesses” group', async () => {
    const { groups } = await service.catalogue();
    expect(groups.map((g) => g.id)).not.toContain('businesses');
    expect(groups.every((g) => g.templates.length > 0)).toBe(true);
  });

  it.each(Object.values(Industry))(
    'setup’s industry %s suggests an organisation template or none, and never fails',
    async (industry) => {
      const { suggested, groups } = await service.catalogue({ industry });
      if (suggested === null) return;
      const card = groups
        .flatMap((g) => g.templates)
        .find((t) => t.id === suggested)!;
      expect(card.group).toBe('organisations');
      expect(card.suggested).toBe(true);
    },
  );

  it('a staff-made business template still gets its group back', async () => {
    const staff = new TemplateService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {
        all: jest.fn().mockResolvedValue([
          ...TEMPLATES,
          {
            ...TEMPLATES[0],
            id: 'dental',
            group: 'businesses',
            suggested_for: [Industry.GP_CLINIC],
          },
        ]),
      } as never,
    );
    const { groups, suggested } = await staff.catalogue({
      industry: Industry.GP_CLINIC,
    });
    expect(groups.find((g) => g.id === 'businesses')!.templates).toHaveLength(
      1,
    );
    expect(suggested).toBe('dental');
  });
});
