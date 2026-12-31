import React, { useMemo, useRef, useState } from "react";

import { Button } from "@ally-ui-mono/design-system";
import {
  useGetAssistantHomeQuery,
  useGetBotImagesQuery,
  useGetChatbotWorkingCopyQuery,
  useTestBotDraftMutation,
  useTestChatbotMutation,
} from "@api";
import type { WorkingCopyView } from "@api";
import { UsedChips, improveRequestFor } from "@components/assistant-copilot";
import { PhonePreview } from "@components/good-bots";
import { ApiEndpoints, en } from "@constants";
import { ChatbotTestStreamUnavailable, useChatbotTestStream } from "@hooks/useChatbotTestStream";
import type {
  AssistantCopilotRequest,
  BotPageView,
  Chatbot,
  ReplyUsed,
  TestChatbotResponse,
} from "@types";

import { HOME, fill } from "./copy";
import { PROOF_COPY } from "./copy/proof";
import { citationsOf, isInternalSource } from "./tryItSources";
import { pickCopy } from "../../botPage/copy";
import { useLiveSteps } from "../../botPage/liveSteps";
import { Chat, ChatItem, PendingReply } from "../../botPage/screens/Chat";
import "../../botPage/page.css";
import { surfaceProps } from "../../botPage/theme";
import { readableAccent } from "../../utils/colourPicks";

import type { PublicBotPage, PublicStep, StatusCode } from "../../botPage/types";

const COPILOT_USED = en.assistantCopilot.used;

const STEP_KINDS = ["search", "find", "create", "update", "cancel", "hand_over", "writing"];
const WHEN = /\b\d{1,2}[:.]\d{2}\b|\b(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/i;

/** Try it's stream passes ally-ai's activity as it is; shown as the page shows it (chunk 6b). */
function previewStep(activity: { kind: string; list?: string; title?: string }): PublicStep {
  const kind = (
    STEP_KINDS.includes(activity.kind) ? activity.kind : "writing"
  ) as PublicStep["kind"];
  if (kind === "find" && activity.list) return { kind, label: activity.list };
  if (
    ["create", "update", "cancel"].includes(kind) &&
    activity.title &&
    WHEN.test(activity.title)
  ) {
    return { kind, label: activity.title };
  }
  return { kind };
}

const STATUS: readonly StatusCode[] = [
  "thinking",
  "searching",
  "found",
  "checking",
  "rewriting",
  "writing",
];
/** The test endpoint accepts at most 20 earlier messages, as WhatsApp keeps. */
const MAX_HISTORY = 20;

/** The page as visitors see it, from the saved settings and the brand's images. */
const usePreviewPage = (bot: Chatbot, view: BotPageView | null): PublicBotPage | null => {
  const { data: images } = useGetBotImagesQuery(bot.id);
  return useMemo(() => {
    if (!view) return null;
    const { branding, brand } = view.settings;
    const byId = new Map((images ?? []).map(image => [image.id, image]));
    const logo = brand.logo ? byId.get(brand.logo) : undefined;
    const cover = brand.coverImage ? byId.get(brand.coverImage) : undefined;
    const accent = readableAccent(brand.accent ?? branding.accentColour);
    const logoSrc = logo?.urls[256] ?? branding.logoUrl ?? null;
    return {
      slug: view.slug,
      access: view.access,
      branding: {
        ...branding,
        logoUrl: logoSrc,
        accentColour: accent,
        look: {
          headingStyle: brand.headingStyle,
          theme: brand.theme,
          accent,
          logo: logoSrc
            ? { src: logoSrc, srcset: "", width: 256, height: 256, alt: logo?.alt ?? "" }
            : null,
          cover: cover
            ? { src: cover.urls[768], srcset: "", width: 768, height: 432, alt: cover.alt ?? "" }
            : null,
        },
      },
      suggestedQuestions: view.settings.suggestedQuestions,
      prechat: [],
      maxMessageChars: view.settings.limits.maxMessageChars,
      language: view.settings.language,
      turnstileSiteKey: null,
    };
  }, [images, view]);
};

/**
 * UX2 (§7, "moments of proof"): the first answer from the owner's own sources gets a short
 * highlight naming where it came from ("It answered from page 2 of Ghar-Ki-Roti.pdf."). Null for
 * a reply with no source (declined, a greeting, a crisis reply).
 */
export const proofLine = (result: TestChatbotResponse): string | null => {
  if (String(result.handledBy) !== "rag") return null;
  // RX1 B8: never "It answered from Typed by hand" or the setup's own notes.
  const first = result.citations.find(
    c => c.document_title?.trim() && !isInternalSource(c.document_title),
  );
  if (!first) return null;
  const title = first.document_title.trim();
  return first.page_from > 0
    ? fill(PROOF_COPY.page, { page: first.page_from, title })
    : fill(PROOF_COPY.source, { title });
};

const PROOF_SEEN = (botId: string) => `ally-proof-seen:${botId}`;
const proofSeen = (botId: string): boolean => {
  try {
    return localStorage.getItem(PROOF_SEEN(botId)) === "1";
  } catch {
    return false;
  }
};
const markProofSeen = (botId: string) => {
  try {
    localStorage.setItem(PROOF_SEEN(botId), "1");
  } catch {
    // Private mode: it may show again next time, which is fine.
  }
};

/**
 * TE1 findings (Guided sessions, round 2): the draft a guided-session bot's Try it answers through,
 * or null. Before go-live the draft is the session bot's truth (its purpose and script reach the
 * assistant only when the draft is projected), so Try it runs the same path as Edit's Test column
 * (`/v1/bot-drafts/:id/test`), which projects it first. A live bot, and every other bot, keeps the
 * assistant's own test.
 */
export const sessionDraftOf = (
  wc: Pick<WorkingCopyView, "draftId" | "live" | "fields"> | undefined,
): string | null => {
  if (!wc?.draftId || wc.live) return null;
  return wc.fields?.purpose?.value === "session" ? wc.draftId : null;
};

/** What "Why this answer?" shows for one reply (chunk 20d-2), from what the run already returns. */
interface Why {
  id: string;
  question: string;
  passages: { title: string; section: string | null }[];
  ms: number | null;
  declined: boolean;
  /** A topic to avoid, shown only when the reply declined and the question touches it. */
  topic: string | null;
  /** OX1 §5: the reply, and what it used (the "Used" chips). */
  reply: string;
  used: ReplyUsed[] | undefined;
  crisis: boolean;
}

/** The topic a declined question touches: its words (or their stems) appear in the question. */
export const avoidedTopic = (question: string, topics: string[]): string | null => {
  const words = question.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  // Plural or not: "prices" and "price", "therapies" and "therapy".
  const stem = (w: string) => w.replace(/ies$/, "y").replace(/s$/, "");
  const asked = new Set(words.map(stem));
  return (
    topics.find(topic => {
      const parts = (topic.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map(stem);
      return parts.length > 0 && parts.every(p => asked.has(p));
    }) ?? null
  );
};

const whyOf = (question: string, result: TestChatbotResponse, topics: string[]): Why => {
  const declined = String(result.handledBy) === "declined";
  return {
    id: `w${Date.now()}`,
    question,
    passages: result.citations.map(c => ({
      title: c.document_title,
      section: c.section_path || null,
    })),
    ms: typeof result.latencyMs === "number" ? result.latencyMs : null,
    declined,
    topic: declined ? avoidedTopic(question, topics) : null,
    reply: result.reply,
    used: result.used,
    crisis: String(result.handledBy) === "crisis",
  };
};

/**
 * "Why this answer?" under the phone, one per reply, newest first (chunk 20d-2), with the "Used"
 * chips (OX1 §5) and "Improve this answer" (X10: not on a crisis reply).
 */
const WhyList: React.FC<{
  whys: Why[];
  onImprove?: (request: AssistantCopilotRequest) => void;
}> = ({ whys, onImprove }) => (
  <ol className="ally-why" data-testid="why-this-answer">
    {[...whys].reverse().map(why => (
      <li key={why.id}>
        <UsedChips used={why.used} />
        {onImprove && !why.crisis && (
          <Button
            variant="ghost"
            type="button"
            onClick={() => onImprove(improveRequestFor(why.reply))}
          >
            {COPILOT_USED.improve}
          </Button>
        )}
        <details className="ally-home__details">
          <summary>
            {HOME.why.toggle}{" "}
            <span className="ds-type-body-compact text-ds-muted">“{why.question}”</span>
          </summary>
          <div className="ally-home__details-body ds-type-body-compact text-ds-muted">
            {why.topic && <p>{fill(HOME.why.avoid, { topic: why.topic })}</p>}
            {why.declined && !why.topic && <p>{HOME.why.declined}</p>}
            <p className="ally-field__label ds-type-label">{HOME.why.passages}</p>
            {why.passages.length ? (
              <ul>
                {why.passages.map((p, n) => (
                  <li key={n}>{p.section ? `${p.title} · ${p.section}` : p.title}</li>
                ))}
              </ul>
            ) : (
              <p>{HOME.why.none}</p>
            )}
            {why.ms !== null && <p>{fill(HOME.why.time, { s: (why.ms / 1000).toFixed(1) })}</p>}
          </div>
        </details>
      </li>
    ))}
  </ol>
);

/**
 * A booking or change in Try it is checked, then rolled back (chunk 6): when the run wrote, a
 * line under the reply says so (chunk 5b).
 */
export const testOnlyNotice = (
  result: Pick<TestChatbotResponse, "previewWrite" | "wouldRemember">,
): ChatItem[] => {
  // What the run would have remembered (chunk 8a): one line each, then the same test-only note.
  const remember = (result.wouldRemember ?? []).map((line, index) => ({
    id: `r${Date.now()}-${index}`,
    role: "notice" as const,
    text: fill(HOME.memory.wouldRemember, { line }),
    citations: [],
  }));
  return result.previewWrite || remember.length
    ? [
        ...remember,
        {
          id: `n${Date.now()}`,
          role: "notice",
          text: HOME.userLists.tryIt.testOnly,
          citations: [],
        },
      ]
    : [];
};

/**
 * Try it (chunk 20d): the real bot page chat, in the page's brand, inside a phone, answering
 * through the same test stream Preview used (so answers, sources and the crisis path match the
 * live page). Nothing here is stored as a conversation.
 */
export const TryIt: React.FC<{
  bot: Chatbot;
  page: BotPageView | null;
  onClose: () => void;
  /** A question to start with, put in the box (Lists' guided setup, chunk 5b). */
  question?: string;
  /** OX1 X10: "Improve this answer" opens the copilot with the reply attached. */
  onImprove?: (request: AssistantCopilotRequest) => void;
}> = ({ bot, page, onClose, question, onImprove }) => {
  const preview = usePreviewPage(bot, page);
  const copy = useMemo(() => pickCopy(preview?.language ?? "en", "en"), [preview?.language]);
  const { data: wc } = useGetChatbotWorkingCopyQuery(bot.id);
  const sessionDraft = sessionDraftOf(wc);
  const stream = useChatbotTestStream(
    sessionDraft ? ApiEndpoints.BOT_DRAFTS.TEST_STREAM : ApiEndpoints.CHATBOTS.TEST_STREAM,
  );
  const [testBot] = useTestChatbotMutation();
  const [testDraft] = useTestBotDraftMutation();
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [pending, setPending] = useState<PendingReply | null>(null);
  const live = useLiveSteps();
  const [error, setError] = useState<string | null>(null);
  const conversation = useRef<string | undefined>();
  const [whys, setWhys] = useState<Why[]>([]);
  const [proof, setProof] = useState<string | null>(null);
  const draft = useMemo(() => (question ? { text: question } : null), [question]);
  const { data: home } = useGetAssistantHomeQuery(bot.id);
  const topics = (home?.fields.avoidTopics?.value as string[] | undefined) ?? [];

  const send = async (text: string, action?: string) => {
    const history = messages
      .filter(m => m.role === "user" || m.role === "assistant")
      .slice(-MAX_HISTORY)
      .map(m => ({ role: m.role as "user" | "assistant", content: m.text }));
    setMessages(list => [...list, { id: `u${Date.now()}`, role: "user", text, citations: [] }]);
    setPending({ status: "thinking", text: "" });
    live.start();
    setError(null);
    const request = {
      id: sessionDraft ?? bot.id,
      message: text,
      history,
      conversationId: conversation.current,
      ...(action ? { action } : {}),
    };
    let arrived = "";
    try {
      let result: TestChatbotResponse;
      try {
        result = await stream.run(request, {
          onStatus: status => {
            // A draft sent back to be rewritten (chunk H1): its streamed text goes.
            if (status.code === "rewriting") arrived = "";
            setPending(
              p =>
                p && {
                  ...p,
                  ...(status.code === "rewriting" ? { text: "" } : {}),
                  status: STATUS.includes(status.code as StatusCode)
                    ? (status.code as StatusCode)
                    : p.status,
                },
            );
          },
          onStep: () => undefined,
          // The same live steps as the page (chunk 6b); a write's title only when it's a time.
          onActivity: activity => live.push(previewStep(activity)),
          onToken: piece => {
            arrived += piece;
            setPending(p => p && { ...p, text: arrived });
          },
        });
      } catch (failure) {
        if (!(failure instanceof ChatbotTestStreamUnavailable)) throw failure;
        result = sessionDraft
          ? ((await testDraft(request).unwrap()) as TestChatbotResponse)
          : await testBot(request).unwrap();
      }
      conversation.current = result.conversationId;
      setWhys(list => [...list, whyOf(text, result, topics)]);
      const proven = proofLine(result);
      if (proven && !proofSeen(bot.id)) {
        markProofSeen(bot.id);
        setProof(proven);
      }
      setMessages(list => [
        ...list,
        {
          id: `a${Date.now()}`,
          role: "assistant",
          text: result.reply,
          citations: citationsOf(result),
          // As on the page: the thumbs show under the assistant's own answers (chunk Q2a).
          rateable: ["rag", "declined", "clarified"].includes(String(result.handledBy)),
          // BT1: the same chips and cards as the page; a Confirm's done card says "Test only".
          ...(result.confirmation ? { confirmation: result.confirmation } : {}),
          ...(result.parts ? { parts: result.parts } : {}),
          // MM1: a file from the library, under the reply as on the page.
          ...(result.media ? { media: result.media } : {}),
        },
        ...testOnlyNotice(result),
      ]);
    } catch {
      setError(copy.errors.INTERNAL);
    } finally {
      live.stop();
      setPending(null);
    }
  };

  return (
    <div className="ally-home__try" data-testid="try-it">
      <div className="ally-home__panel-head">
        <div>
          <h2 className="ally-heading ally-home__panel-title">{HOME.tryPanel.title}</h2>
          <p className="ds-type-body-compact text-ds-muted">{HOME.tryPanel.hint}</p>
        </div>
        <div className="ally-btn-row">
          {messages.length > 0 && (
            <Button
              variant="secondary"
              type="button"
              onClick={() => {
                stream.cancel();
                setMessages([]);
                setWhys([]);
                conversation.current = undefined;
              }}
            >
              {HOME.tryPanel.newChat}
            </Button>
          )}
          <Button variant="secondary" type="button" onClick={onClose}>
            {HOME.tryPanel.close}
          </Button>
        </div>
      </div>
      {preview && (
        <PhonePreview label={HOME.tryPanel.title}>
          <div
            {...surfaceProps(preview.branding)}
            className="brand-surface bp-root ally-home__try-page"
          >
            <Chat
              page={preview}
              copy={copy}
              messages={messages}
              pending={pending ? { ...pending, step: live.current, slow: live.slow } : null}
              busy={pending !== null}
              error={error}
              onSend={text => void send(text)}
              onTap={button => void send(button.label, button.token)}
              onNewChat={() => {
                setMessages([]);
                setWhys([]);
                conversation.current = undefined;
              }}
              // Shown so the owner sees what visitors see; Preview stores no messages, so a
              // rating here isn't counted (chunk Q2a).
              onRate={() => undefined}
              returnedDraft={draft}
            />
          </div>
        </PhonePreview>
      )}
      {proof && (
        <div className="ally-proof" role="status" data-testid="try-proof">
          <span className="ally-proof__tick" aria-hidden="true">
            ✓
          </span>
          <p className="ally-proof__text ds-type-body-compact">
            <strong>{proof}</strong> {PROOF_COPY.more}
          </p>
          <Button variant="ghost" type="button" onClick={() => setProof(null)}>
            {PROOF_COPY.dismiss}
          </Button>
        </div>
      )}
      {whys.length > 0 && <WhyList whys={whys} onImprove={onImprove} />}
    </div>
  );
};
