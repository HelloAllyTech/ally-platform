import { TEMPLATE_KNOWLEDGE_TAG } from '../../knowledge-base/constants/template-knowledge';
import { KbDocumentSourceType } from '../../knowledge-base/enum/knowledge-base.enum';
import type { KnowledgeBaseService } from '../../knowledge-base/service/knowledge-base.service';
import type { BotDraftEntity } from '../entity/bot-draft.entity';
import type { BotDraftService } from '../service/bot-draft.service';

/** A document a template copies onto a chatbot: a library template's knowledge, or T1's starters. */
export interface TemplateDocumentInput {
  title: string;
  text: string;
}

export interface TemplateDocumentDeps {
  knowledge: Pick<KnowledgeBaseService, 'createForChatbot'>;
  drafts: Pick<
    BotDraftService,
    'addKnowledgeDocument' | 'attachDocument' | 'addPendingDocument'
  >;
}

/** The gap a document leaves for the organisation's name, where its name isn't known yet. */
const NAME_GAP = '[Organisation name]';

/** A document's text with the organisation's name put in, or a visible gap where it isn't known. */
export function fillDocumentText(text: string, name: string | null): string {
  const filled = text.replace(/\{name\}/g, name ?? NAME_GAP);
  return name
    ? filled.replace(/\[Organisation name\]|\[Clinic name\]/g, name)
    : filled;
}

/** A title as compared for "the chatbot already has it": case and spacing aside. */
export const documentTitleKey = (title: string): string =>
  title.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Copies a template's documents onto a chatbot as its own private documents, queued for indexing
 * (stage 3's path, shared by library templates and T1's starter documents). Each carries
 * `TEMPLATE_KNOWLEDGE_TAG`, so its first indexing is Ally's cost (R4). On a live chatbot
 * (`staged`) each waits for Publish changes, as an added source does; otherwise it is attached at
 * once. A title in `have` (compared by `documentTitleKey`) is skipped, so a re-run never adds it
 * twice. Returns the documents created, in the template's order.
 */
export async function copyTemplateDocuments(
  deps: TemplateDocumentDeps,
  {
    chatbotId,
    draft,
    documents,
    name,
    staged = false,
    have = [],
  }: {
    chatbotId: string;
    draft: Pick<BotDraftEntity, 'id' | 'chatbotId' | 'ownerUserId'>;
    documents: TemplateDocumentInput[];
    /** The organisation's name, or null while it is still a placeholder. */
    name: string | null;
    staged?: boolean;
    /** Titles the chatbot already has. */
    have?: string[];
  },
): Promise<{ id: string; title: string }[]> {
  const seen = new Set(have.map(documentTitleKey));
  const created: { id: string; title: string }[] = [];
  for (const document of documents) {
    const key = documentTitleKey(document.title);
    if (seen.has(key)) continue;
    seen.add(key);
    const { id } = await deps.knowledge.createForChatbot(chatbotId, {
      sourceType: KbDocumentSourceType.PASTE,
      title: document.title,
      text: fillDocumentText(document.text, name),
      tags: ['onboarding', TEMPLATE_KNOWLEDGE_TAG],
    } as never);
    await deps.drafts.addKnowledgeDocument(draft.id, id);
    if (staged) await deps.drafts.addPendingDocument(draft.id, id);
    else await deps.drafts.attachDocument(draft, id);
    created.push({ id, title: document.title });
  }
  return created;
}
