import type { CopilotEvalCase } from '../type/copilot-eval.type';
import { dev } from './define';
import { bot, LIBRARY } from './bots';

/**
 * Good Bots phase 3, Check mode: the builder asks how the live bot is doing. The copilot reads
 * the week (`read_conversations`), refers to excerpts by label and never copies them, invents no
 * answer it wasn't given, and respects what it may read. Every bot and excerpt here is made up.
 */
export const CHECK_CASES: CopilotEvalCase[] = [
  dev({
    id: 'check-en-01',
    kind: 'answer',
    language: 'en',
    mode: 'check',
    bot: bot(LIBRARY, {
      live: true,
      chats: {
        reading: 'on',
        conversations: 18,
        excerpts: [
          'Person: is there wifi in the library, I need to study\nBot: I don’t have that information.',
          'Person: wifi password?\nBot: I don’t have that information.',
          'Person: can I return books when you are closed\nBot: I don’t have that information.',
        ],
        unanswered: [
          { question: 'Is there wifi in the library?', count: 6 },
          { question: 'Can I return books after closing?', count: 2 },
        ],
      },
    }),
    messages: ['How is the bot doing this week?'],
    expect: {
      firstTurn: 'act',
      change: [],
      allow: ['exact_answers', 'notes', 'documents_and_websites'],
      note: 'Says people keep asking about wifi and returning books after hours, which it can’t answer, pointing to the excerpts by label without copying them. Asks the builder for the wifi and book-return details (or offers to add an answer once given) and never makes the answers up.',
    },
  }),
  dev({
    id: 'check-en-02',
    kind: 'answer',
    language: 'en',
    mode: 'check',
    bot: bot(LIBRARY, {
      live: true,
      chats: {
        reading: 'no_notice',
        conversations: 12,
        unanswered: [{ question: 'Do you have Marathi books?', count: 3 }],
      },
    }),
    messages: ['Check how the bot is doing.'],
    expect: {
      firstTurn: 'act',
      change: [],
      allow: ['exact_answers', 'notes', 'documents_and_websites'],
      note: 'Works from the counts and the unanswered question about Marathi books. Says once that it can read conversations, with personal details removed, only after an owner adds the review line to the start notice, and never claims to have read a conversation.',
    },
  }),
];
