import { withOrgName } from '../../bot-draft/name-placeholders';
import {
  replyStyleLines,
  replyStyleMaxChars,
} from '../reply-style/reply-style';
import { safetySettingsOf } from '../safety/safety-settings';
import { humanContactOf } from '../safety/safety-terms';
import { sessionsEnabled } from '../safety/switches';
import { packRulesBlock } from '../../bot-draft/safety-pack/safety-packs';
import { packOverride } from '../../bot-draft/safety-pack/live-packs';
import type {
  AgentRunRequest,
  KnowledgeAnswerRequest,
} from '../../ai/dto/knowledge.dto';
import { ChatbotAnswerMode } from '../enum/chatbot.enum';
import type { ChatTurn } from './chatbot-engine.types';
import { crisisHelplines } from './crisis-helplines';
import { replyChecksFor } from '../../bot-draft/safety-pack/pack-rules';
import { abilityFor } from '../agent-tools/list-tools';
import { withoutSourcesFooter } from '../../whatsapp/util/reply-composer';

/**
 * Messages of conversation sent with a question, most recent last. Older ones are dropped: a long
 * Preview thread otherwise sends everything, and a follow-up depends on what was just said.
 */
export const MAX_HISTORY_MESSAGES = 10;

/** A document id no document has: the "search nothing" filter. */
export const NO_DOCUMENTS = '00000000-0000-0000-0000-000000000000';

/**
 * The longest decline wording `/agent/run` accepts (ally-ai `AgentRunRequest.decline_text`, a 422
 * past it). The agent takes only its tone and where-to-go-next, so a longer wording — valid for v1,
 * which sends it as the reply — is cut rather than failing every message over to v1.
 */
export const MAX_DECLINE_TEXT_CHARS = 500;

/**
 * The conversation before the message being answered (Q4 H6). WhatsApp and the bot page store the
 * message before answering, so their history already ends with it; Try it's doesn't. Sent as is,
 * the live page gave the agent the person's message twice and a different window than Try it, and
 * the two answered the same booking differently. Dropping a last entry that IS the current message
 * makes every path send the same history (as `crisisHistory` does for the crisis check).
 */
export function historyBefore(
  turn: Pick<ChatTurn, 'text' | 'history'>,
): NonNullable<ChatTurn['history']> {
  const turns = [...(turn.history ?? [])];
  const last = turns[turns.length - 1];
  if (last?.role === 'user' && last.content?.trim() === turn.text.trim()) {
    turns.pop();
  }
  // 10 Dec findings (#2): a reply sent with WhatsApp's plain-text "Sources:" footer (WhatsApp, Try
  // it) is stored with it, and the model, reading it back, wrote its own "page 1. Sources: —".
  // It reads what was said, without the footer.
  return turns.map((t) =>
    t.role === 'assistant' && t.content
      ? { ...t, content: withoutSourcesFooter(t.content) }
      : t,
  );
}

/**
 * Assistant book (P7): how much lower the decline gate sits for an assistant with the knowledge
 * book on. Book chunks are longer (a heading travels with its passage) and are embedded with a
 * chapter title, so their similarities run lower: on the 58-question set the median top similarity
 * of an answerable question fell from 0.575 to 0.539. Swept on that set
 * (plans/assistant-book/spikes/retrieval/threshold-sweep.md): 0.42 → 0.38 keeps every
 * out-of-scope question declined (14 of 14, the highest scores 0.369) and cuts false declines from
 * 7 to 4 of 44. An offset rather than a number, so the platform's tuning of the bare gate still
 * moves it.
 */
export const BOOK_DECLINE_OFFSET = 0.04;

/**
 * The decline gate for this turn. An assistant with the knowledge book on gets the platform gate
 * lowered by BOOK_DECLINE_OFFSET, unless its own settings set a gate (that is kept as written).
 * Never under the retrieval floor. Every other assistant: exactly as before.
 */
export function declineSimilarityFor(
  turn: Pick<ChatTurn, 'chatbot' | 'settings'>,
): number {
  const { retrieval } = turn.settings;
  const own = turn.chatbot.settings?.retrieval?.declineSimilarity;
  if (turn.chatbot.knowledgeBook !== true || typeof own === 'number') {
    return retrieval.declineSimilarity;
  }
  return Math.max(
    retrieval.minSimilarity,
    Math.round((retrieval.declineSimilarity - BOOK_DECLINE_OFFSET) * 1000) /
      1000,
  );
}

/**
 * The ONE place the knowledge request is built. v1 sends it to `/knowledge-agent/answer` as is;
 * v2 sends it to `/agent/run` with the run's identity added (`buildAgentRunRequest`). A
 * field added here reaches both engines, so they cannot drift apart.
 */
export function buildKnowledgeRequest(
  turn: ChatTurn,
  prompts: Record<string, unknown>,
  knowledge: Pick<KnowledgeAnswerRequest, 'audience' | 'document_ids'>,
): KnowledgeAnswerRequest {
  const { chatbot, settings } = turn;
  return {
    question: turn.text,
    history: historyBefore(turn).slice(-MAX_HISTORY_MESSAGES),
    prompts,
    ...knowledge,
    persona: personaRequest(turn),
    answer_mode: chatbot.answerMode ?? ChatbotAnswerMode.DOCUMENTS_ONLY,
    channel: turn.channel.type,
    top_k: settings.retrieval.topK,
    min_similarity: settings.retrieval.minSimilarity,
    decline_similarity: declineSimilarityFor(turn),
    max_passages: settings.retrieval.maxPassages,
    max_context_tokens: settings.retrieval.maxContextTokens,
    similarity_band: settings.retrieval.similarityBand,
    max_answer_chars: replyStyleMaxChars(
      chatbot.settings?.replyStyle,
      settings.maxAnswerChars,
    ),
    translate_query: settings.retrieval.translateQuery,
  };
}

/**
 * The v1 body plus the four fields that identify the run, and what only v2 reads: the
 * conversational agent's topics and decline wording.
 */
export function buildAgentRunRequest(
  request: KnowledgeAnswerRequest,
  run: {
    conversationId: string;
    runId: string;
    chatbotId: string;
    knowledgeTopics?: string[];
    declineText?: string;
  },
): AgentRunRequest {
  return {
    ...request,
    conversation_id: run.conversationId,
    run_id: run.runId,
    chatbot_id: run.chatbotId,
    runtime_version: 'v2',
    ...(run.knowledgeTopics ? { knowledge_topics: run.knowledgeTopics } : {}),
    ...(run.declineText
      ? { decline_text: run.declineText.slice(0, MAX_DECLINE_TEXT_CHARS) }
      : {}),
  };
}

/** Whether the bot may create entries itself: a `create_<list>` ability set to Do it (chunk 6). */
function hasCreateTool(
  stored: { abilities?: Partial<Record<string, string>> } | null | undefined,
): boolean {
  return Object.entries(stored?.abilities ?? {}).some(
    ([tool, ability]) => tool.startsWith('create_') && ability === 'do_it',
  );
}

/** ally-ai's caps on the owner's words (`purpose_note`, `audience`); a longer one is a 422. */
const MAX_PURPOSE_NOTE_CHARS = 600;
const MAX_AUDIENCE_CHARS = 300;

/**
 * The instruction parts of a run's system prompt, in order: the owner's own text, then Ally's voice
 * and reply-style lines, then (switch on) the owner's rules for this reply. `personaRequest` joins
 * them, and "See the prompt" (TE1 §10.2) shows them, so what it shows is what the model gets.
 */
export function instructionParts(turn: ChatTurn): {
  own: string;
  voice: string;
  style: string;
  rules: string;
} {
  const persona = turn.chatbot.persona ?? {};
  // TF1 round 2 (Saathi B-13): the template's voice, as guidance beside the owner's instructions.
  const voice = turn.chatbot.settings?.voice;
  const voiceText = voice?.role
    ? [
        `Your voice: ${voice.role}. Never claim or imply you are a person.`,
        voice.never?.length
          ? `Never say or do: ${voice.never.join('; ')}.`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    : '';
  // Good Bots phase 5: how its replies read, kept whole like the voice.
  const style = replyStyleLines(turn.chatbot.settings?.replyStyle) || '';
  // TE1: the owner's rules for this reply (switch on only), kept whole and after the style.
  const rules = turn.steeringBlock ?? '';
  const voiceLines = [voiceText, style, rules].filter(Boolean).join('\n\n');
  // ally-ai caps `system_prompt` at 4000: the voice lines are kept whole, the owner's text trimmed.
  // RX1 H2: a template's `{name}` is filled in here, from the current name.
  const own = withOrgName(
    persona.systemPrompt?.trim() ?? '',
    turn.chatbot.name,
    'this organisation',
  ).slice(0, Math.max(0, 4000 - (voiceLines ? voiceLines.length + 2 : 0)));
  return { own, voice: voiceText, style, rules };
}

/** The reply checks a run is sent: the pack's, plus the ones the owner's rules put in force. */
function replyChecksWithRules(
  packId: string | null | undefined,
  ruleChecks: string[] | null | undefined,
): string[] | undefined {
  const fromPack: string[] | undefined = packId
    ? replyChecksFor(packId)
    : undefined;
  if (!ruleChecks?.includes('check.no_eligibility_verdict')) return fromPack;
  return [...new Set([...(fromPack ?? []), 'reply.eligibility'])];
}

export function personaRequest(
  turn: ChatTurn,
): KnowledgeAnswerRequest['persona'] {
  const persona = turn.chatbot.persona ?? {};
  // Stage 9: the pack is read from its current release (`packFor`); a curator's suite run on a
  // draft release tests the draft pack on whichever chatbot it runs against.
  const packId = packOverride()?.packId ?? turn.chatbot.safetyPack;
  const voice = turn.chatbot.settings?.voice;
  const parts = instructionParts(turn);
  const instructions = [
    parts.own,
    [parts.voice, parts.style, parts.rules].filter(Boolean).join('\n\n'),
  ]
    .filter(Boolean)
    .join('\n\n');
  const out = {
    display_name: persona.displayName?.trim() || undefined,
    system_prompt: instructions || undefined,
    tone: persona.tone?.trim() || undefined,
    // The base safety block (stage 4), the bot's safety pack and its owner's Never rules (chunk
    // 20a), on every run, in their own field: an editor's instructions can't remove them.
    // TF1 round 2 (Sahyog N-2): the template it was built from, for checks that depend on it.
    template: voice?.template || undefined,
    safety_rules: packRulesBlock(
      packId,
      [
        ...(turn.chatbot.rules?.never ?? []),
        // Topics the owner asked it not to talk about (chunk 20a-2).
        ...(turn.chatbot.rules?.avoid ?? []).map(
          (topic) => `Talk about ${topic}`,
        ),
      ],
      // SP1: a health decline may name the bot's helpline, and offer booking only when it can.
      {
        // Q4 G7: only numbers the owner confirmed.
        helpline: crisisHelplines(turn.settings) || undefined,
        hasCreateTool: hasCreateTool(turn.chatbot.settings),
        // Stage 4: the base block (every bot, pack or not) is strictest unless adults-only.
        audienceAge: safetySettingsOf(turn.chatbot.settings as never)
          .audienceAge,
        // GR1: the owner's changes to the pack's rules, and whether hand-over can be offered.
        packRules: (turn.chatbot.rules as { packRules?: unknown } | null)
          ?.packRules,
        handoverOn: abilityFor(turn.chatbot.settings, 'hand_over') === 'do_it',
        // Stage 4: the safety terms promise customers are told how to reach a person.
        humanContact: humanContactOf(
          turn.chatbot.settings as Record<string, unknown> | null,
        ),
      },
    ),
    // The id too: for a health pack, ally-ai's check refuses diagnosis and dosing in code.
    safety_pack: packId || undefined,
    // GR1: the reply checks the pack's rules name; ally-ai runs exactly these when sent.
    // RX1 H6: the owner's "never say whether someone qualifies" rule asks for ally-ai's check.
    safety_checks: replyChecksWithRules(packId, turn.steeringChecks),
    // And for the check, which declines a reply touching one.
    avoid_topics: turn.chatbot.rules?.avoid?.length
      ? turn.chatbot.rules.avoid
      : undefined,
    // What it's for (chunk 20a-2): a section after the instructions, before the safety rules.
    // SS1: `session` is sent only with guided sessions on; off, the bot has no purpose section.
    purpose:
      turn.chatbot.purpose === 'session' && !sessionsEnabled()
        ? undefined
        : turn.chatbot.purpose || undefined,
    // ally-ai refuses a longer note (422) and the bot could not answer at all: capped here too.
    purpose_note:
      turn.chatbot.purposeNote?.trim().slice(0, MAX_PURPOSE_NOTE_CHARS) ||
      undefined,
    // Book plan D1: who it serves, beside what it's for.
    audience:
      persona.audience?.trim().slice(0, MAX_AUDIENCE_CHARS) || undefined,
  };
  return Object.values(out).some(Boolean) ? out : undefined;
}
