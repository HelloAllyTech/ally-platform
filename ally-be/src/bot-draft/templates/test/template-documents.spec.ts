import { TEMPLATE_KNOWLEDGE_TAG } from '../../../knowledge-base/constants/template-knowledge';
import {
  copyTemplateDocuments,
  documentTitleKey,
  fillDocumentText,
} from '../template-documents';

/** Copying a template's documents onto a chatbot: library templates and T1's starter documents. */
describe('copyTemplateDocuments', () => {
  const setup = () => {
    let n = 0;
    const knowledge = {
      createForChatbot: jest.fn(async () => ({ id: `doc-${++n}` })),
    };
    const drafts = {
      addKnowledgeDocument: jest.fn(async () => undefined),
      attachDocument: jest.fn(async () => undefined),
      addPendingDocument: jest.fn(async () => undefined),
    };
    return { knowledge, drafts };
  };
  const draft = { id: 'draft-1', chatbotId: 'bot-1', ownerUserId: 7 };
  const DOCS = [
    {
      title: 'About us',
      text: 'Welcome to {name}. [Organisation name] helps.',
    },
    { title: 'Opening hours', text: 'Open on weekdays.' },
  ];

  it('creates each as the chatbot’s own pasted document, paid for by Ally, and attaches it', async () => {
    const deps = setup();
    const created = await copyTemplateDocuments(deps as never, {
      chatbotId: 'bot-1',
      draft,
      documents: DOCS,
      name: 'Kind Org',
    });
    expect(created).toEqual([
      { id: 'doc-1', title: 'About us' },
      { id: 'doc-2', title: 'Opening hours' },
    ]);
    expect(deps.knowledge.createForChatbot).toHaveBeenNthCalledWith(
      1,
      'bot-1',
      {
        sourceType: 'paste',
        title: 'About us',
        text: 'Welcome to Kind Org. Kind Org helps.',
        tags: ['onboarding', TEMPLATE_KNOWLEDGE_TAG],
      },
    );
    expect(deps.drafts.addKnowledgeDocument).toHaveBeenCalledWith(
      'draft-1',
      'doc-1',
    );
    expect(deps.drafts.attachDocument).toHaveBeenCalledWith(draft, 'doc-2');
    expect(deps.drafts.addPendingDocument).not.toHaveBeenCalled();
  });

  it('on a live chatbot, each waits for Publish changes instead of being attached', async () => {
    const deps = setup();
    await copyTemplateDocuments(deps as never, {
      chatbotId: 'bot-1',
      draft,
      documents: DOCS,
      name: 'Kind Org',
      staged: true,
    });
    expect(deps.drafts.addPendingDocument).toHaveBeenCalledTimes(2);
    expect(deps.drafts.addKnowledgeDocument).toHaveBeenCalledTimes(2);
    expect(deps.drafts.attachDocument).not.toHaveBeenCalled();
  });

  it('skips a title the chatbot already has, and a title the template repeats', async () => {
    const deps = setup();
    const created = await copyTemplateDocuments(deps as never, {
      chatbotId: 'bot-1',
      draft,
      documents: [...DOCS, { title: 'about  US', text: 'Again.' }],
      name: null,
      have: ['  opening HOURS '],
    });
    expect(created.map((d) => d.title)).toEqual(['About us']);
    expect(deps.knowledge.createForChatbot).toHaveBeenCalledTimes(1);
  });

  it('copies nothing for no documents', async () => {
    const deps = setup();
    expect(
      await copyTemplateDocuments(deps as never, {
        chatbotId: 'bot-1',
        draft,
        documents: [],
        name: 'Kind Org',
      }),
    ).toEqual([]);
    expect(deps.knowledge.createForChatbot).not.toHaveBeenCalled();
  });
});

describe('fillDocumentText', () => {
  it('puts the name in, or leaves a visible gap while the name is unknown', () => {
    expect(fillDocumentText('At {name}, [Clinic name].', 'Kind Org')).toBe(
      'At Kind Org, Kind Org.',
    );
    expect(fillDocumentText('At {name}, [Organisation name].', null)).toBe(
      'At [Organisation name], [Organisation name].',
    );
  });

  it('compares titles without case or extra spaces', () => {
    expect(documentTitleKey('  About   Us ')).toBe(
      documentTitleKey('about us'),
    );
  });
});
