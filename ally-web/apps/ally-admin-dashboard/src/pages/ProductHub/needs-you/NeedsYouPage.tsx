import React, { useEffect, useId, useRef, useState } from "react";

import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubNeedsYouItem,
  type HubUpdate,
  useAnswerHeldQuestionMutation,
  useGetHubNeedsYouQuery,
  useNotSureHeldQuestionMutation,
  useReadHubUpdatesMutation,
} from "@api/productHubNeedsYou";

import { needsYouCopy as c } from "../copy";
import { hubPath } from "../hubRoutes";
import { linkButton, PassPanel, primaryButton, quietButton, SendBackPanel } from "./PassPanels";

const initials = (name: string | null | undefined) =>
  (name ?? "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase())
    .join("") || "?";

const Avatar: React.FC<{ name: string | null | undefined; tone?: string }> = ({
  name,
  tone = "bg-[#007d79]",
}) => (
  <span
    aria-hidden
    className={`flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white ${tone}`}
  >
    {initials(name)}
  </span>
);

/**
 * Needs you (chunk 07; canvas boards NeedsYou, PassedToPriya, NeedsYouPriya, NeedsYouMobile). It
 * opens on the question itself: one precise question, why you, about 30 seconds, what the idea's
 * owner will see, then the next one or "you're all clear". Only cards only you can answer are here;
 * a question about your own idea stays in that idea's conversation.
 */
export const NeedsYouPage: React.FC = () => {
  const { data, isLoading, isError, refetch } = useGetHubNeedsYouQuery();
  const [params, setParams] = useSearchParams();

  if (isLoading)
    return (
      <div role="status" className="flex items-center gap-2 p-6 text-sm text-typography-700">
        <InlineLoading />
        <span>{c.loading}</span>
      </div>
    );
  if (isError || !data)
    return (
      <div className="flex flex-wrap items-center gap-3 p-6 text-sm">
        <span className="text-typography-900">{c.loadFailed}</span>
        <button type="button" className={linkButton} onClick={() => refetch()}>
          {c.retry}
        </button>
      </div>
    );

  const items = data.items;
  const index = Math.max(
    0,
    items.findIndex(i => i.id === params.get("q")),
  );
  const open = items[index] ?? null;
  const pick = (id: string | null) => setParams(id ? { q: id } : {}, { replace: true });

  return (
    <div
      data-testid="product-hub-needs-you"
      className="flex min-h-full flex-wrap-reverse md:flex-nowrap"
    >
      <Queue
        items={items}
        openId={open?.id ?? null}
        onPick={pick}
        updates={data.updates}
        unread={data.unread}
      />
      <main className="flex min-w-0 flex-[999_1_560px] flex-col gap-4 px-4 py-4 md:px-6">
        {open ? (
          <Question
            key={open.id}
            item={open}
            index={index}
            total={items.length}
            next={items[index + 1] ?? (index > 0 ? items[0] : null)}
            seconds={data.secondsPerCard}
            onSkip={() => pick((items[index + 1] ?? items[0]).id)}
          />
        ) : (
          <AllClear />
        )}
      </main>
    </div>
  );
};

const AllClear: React.FC = () => (
  <section
    data-testid="product-hub-all-clear"
    className="flex flex-col gap-2 border border-border-light bg-white p-6"
  >
    <h1 className="m-0 text-xl font-medium text-typography-900">{c.allClear}</h1>
    <p className="m-0 text-sm text-typography-700">{c.allClearWhat}</p>
  </section>
);

const Question: React.FC<{
  item: HubNeedsYouItem;
  index: number;
  total: number;
  next: HubNeedsYouItem | null;
  seconds: number;
  onSkip: () => void;
}> = ({ item, index, total, next, seconds, onSkip }) => {
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [panel, setPanel] = useState<null | "pass" | "back" | "unsure">(null);
  const [note, setNote] = useState("");
  const [answer, answering] = useAnswerHeldQuestionMutation();
  const [notSure, sendingNotSure] = useNotSureHeldQuestionMutation();
  const busy = answering.isLoading || sendingNotSure.isLoading;
  const fail = (e: unknown) => toast.error(hubErrorMessage(e, c.failed));
  const owner = item.owner.name ?? "The idea's owner";
  const passer = item.from.name ?? "Someone";
  const ago = c.ago(item.heldSince);
  const send = () =>
    answer({ questionId: item.id, answer: text.trim() })
      .unwrap()
      .then(() => toast.success(c.thanks))
      .catch(fail);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 text-[13px] text-typography-700">
        <span className="bg-gray-900 px-2 py-0.5 font-semibold text-white">
          {c.of(index + 1, total)}
        </span>
        <span>{c.aboutSeconds(seconds)}</span>
        <span className="flex-1" />
        {total > 1 && (
          <button type="button" className={linkButton} onClick={onSkip}>
            {c.skipNext}
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="m-0 text-xl font-medium text-typography-900">{item.ideaTitle}</h1>
        <span className="text-[13px] text-typography-700">
          {c.ideaLine(owner, item.piece?.name ?? "", item.checks.map(k => k.label).join(", "))}
          {ago ? ` · ${item.sentBack ? c.sentBackAgo(ago) : c.passedAgo(ago)}` : ""}
        </span>
      </div>
      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_480px] flex-col gap-3">
          {item.from.note && (
            <div className="flex items-start gap-2.5">
              <Avatar name={item.from.name} />
              <div className="border border-border-light bg-white px-3.5 py-2.5 text-sm leading-normal">
                {item.from.note}
              </div>
            </div>
          )}
          <article
            aria-label="Question for you"
            data-testid="product-hub-held-question"
            className="flex flex-col gap-3 border border-primary-500 bg-white p-4 md:p-5"
          >
            <div className="text-xs font-semibold text-[#0043ce]">Why you: {item.whyYou}</div>
            <h2 className="m-0 text-lg font-medium leading-snug text-typography-900">
              {item.question.text}
            </h2>
            <p className="m-0 text-[13px] text-typography-700">
              {c.whyAsking}: {item.question.why}
              {item.question.researchNote ? ` ${c.found}: ${item.question.researchNote}` : ""}
            </p>
            {item.question.options.length > 0 && (
              <div className="flex flex-col gap-2">
                {item.question.options.map(o => (
                  <button
                    key={o.label}
                    type="button"
                    disabled={busy}
                    className={`min-h-12 border bg-white px-3.5 py-2.5 text-left ${
                      text === o.label ? "border-primary-500 bg-[#edf5ff]" : "border-[#c6c6c6]"
                    }`}
                    onClick={() => setText(o.label)}
                  >
                    <span className="block text-[15px] text-typography-900">{o.label}</span>
                    {o.consequence && (
                      <span className="text-[13px] text-typography-700">{o.consequence}</span>
                    )}
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-4 border-t border-border-light pt-3">
              <button type="button" className={linkButton} onClick={() => box.current?.focus()}>
                {c.somethingElse}
              </button>
              {item.canPassOn && (
                <button type="button" className={linkButton} onClick={() => setPanel("pass")}>
                  {c.passOn}
                </button>
              )}
              {item.sendBackTo && (
                <button type="button" className={quietButton} onClick={() => setPanel("back")}>
                  {c.sendBack(item.sendBackTo.name ?? passer)}
                </button>
              )}
              <button type="button" className={quietButton} onClick={() => setPanel("unsure")}>
                {c.notSure}
              </button>
            </div>
            <p className="m-0 text-xs text-typography-700">
              {c.willSee(owner)} <em>"{item.credit}"</em>
            </p>
          </article>
          {panel === "pass" && (
            <PassPanel questionId={item.id} passingOn onCancel={() => setPanel(null)} />
          )}
          {panel === "back" && item.sendBackTo && (
            <SendBackPanel
              questionId={item.id}
              to={item.sendBackTo.name ?? passer}
              onCancel={() => setPanel(null)}
            />
          )}
          {panel === "unsure" && (
            <div className="flex flex-col gap-2 border border-border-light bg-white p-4">
              <label htmlFor={`${id}-n`} className="text-sm text-typography-900">
                {c.notSureNote}
              </label>
              <textarea
                id={`${id}-n`}
                value={note}
                onChange={e => setNote(e.target.value)}
                rows={2}
                maxLength={4000}
                className="w-full border border-border-light p-2 text-sm"
              />
              <div className="flex gap-4">
                <button
                  type="button"
                  className={primaryButton}
                  disabled={busy}
                  onClick={() =>
                    notSure({ questionId: item.id, note: note.trim() || undefined })
                      .unwrap()
                      .catch(fail)
                  }
                >
                  {c.send}
                </button>
                <button type="button" className={quietButton} onClick={() => setPanel(null)}>
                  {c.cancel}
                </button>
              </div>
            </div>
          )}
          <form
            className="flex items-end gap-1 border-b-2 border-primary-500 bg-white px-2 py-1"
            onSubmit={e => {
              e.preventDefault();
              if (text.trim() && !busy) send();
            }}
          >
            <label htmlFor={`${id}-a`} className="sr-only">
              {c.ownWords}
            </label>
            <textarea
              id={`${id}-a`}
              ref={box}
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder={c.ownWords}
              rows={1}
              maxLength={4000}
              className="min-h-10 min-w-0 flex-1 resize-y border-0 bg-transparent px-2 py-2.5 text-[15px] outline-none"
            />
            <button
              type="submit"
              aria-label={c.send}
              disabled={busy || !text.trim()}
              className="flex size-10 shrink-0 items-center justify-center border-0 bg-primary-500 text-white disabled:opacity-50"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden
              >
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          </form>
          <div className="border border-dashed border-[#c6c6c6] bg-white px-3.5 py-2.5 text-[13px] text-typography-700">
            {next && next.id !== item.id ? (
              <>
                <span>{c.next("")}</span>
                <strong className="font-medium text-typography-900">{next.question.text}</strong>
                {total === 2 ? ` ${c.thenClear}` : ""}
              </>
            ) : (
              c.lastOne
            )}
          </div>
        </div>
        <CardSoFar item={item} />
      </div>
    </>
  );
};

/** The card so far, folded to what the question needs: its piece's checks, yours marked. */
const CardSoFar: React.FC<{ item: HubNeedsYouItem }> = ({ item }) => (
  <aside
    aria-label={c.cardSoFar}
    className="flex min-w-0 max-w-[400px] flex-[1_1_300px] flex-col border border-border-light bg-white"
  >
    <div className="flex items-baseline gap-2 px-4 pb-2 pt-3">
      <h2 className="m-0 flex-1 text-sm font-semibold text-typography-900">{c.cardSoFar}</h2>
    </div>
    {item.piece && (
      <div className="flex flex-col border-t border-border-light">
        <div className="flex items-baseline gap-2 px-4 py-2">
          <span className="bg-[#edf5ff] px-1.5 text-xs text-[#0043ce]">
            {item.piece.met} of {item.piece.total}
          </span>
          <span className="text-sm font-medium text-typography-900">{item.piece.name}</span>
        </div>
        <ul className="m-0 list-none p-0">
          {item.piece.checks.map(k => (
            <li
              key={k.key}
              className={`flex gap-2 px-4 py-2 text-sm ${
                k.yours ? "border-y border-[#f1c21b] bg-[#fff8e1]" : "border-t border-gray-100"
              }`}
            >
              <span
                aria-label={c.verdict[k.verdict]}
                className={k.verdict === "met" ? "font-semibold text-[#198038]" : "text-[#8d8d8d]"}
              >
                {k.verdict === "met" ? "✓" : k.yours ? "●" : "○"}
              </span>
              <div className="min-w-0">
                <div
                  className={k.yours ? "font-medium text-typography-900" : "text-typography-900"}
                >
                  {k.label}
                  {k.yours ? ` (${c.yourQuestion})` : ""}
                </div>
                {k.quote && <div className="truncate text-xs text-typography-700">"{k.quote}"</div>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    )}
    {item.otherPieces.length > 0 && (
      <div className="border-t border-border-light px-4 py-2.5 text-[13px] text-typography-700">
        {c.notStarted(item.otherPieces.map(p => p.name).join(", "))}
      </div>
    )}
    {item.related.length > 0 && (
      <div className="flex flex-col gap-2 border-t border-border-light px-4 py-3">
        <h3 className="m-0 text-xs font-semibold text-typography-700">{c.related}</h3>
        {item.related.map((r, i) => (
          <div key={i} className="text-[13px] leading-normal">
            <div className="text-typography-700">{r.text}</div>
            <div className="text-typography-900">
              "{r.answer}"{r.by ? ` · ${r.by}` : ""}
            </div>
          </div>
        ))}
      </div>
    )}
  </aside>
);

const Queue: React.FC<{
  items: HubNeedsYouItem[];
  openId: string | null;
  onPick: (id: string) => void;
  updates: HubUpdate[];
  unread: number;
}> = ({ items, openId, onPick, updates, unread }) => {
  const [read, reading] = useReadHubUpdatesMutation();
  // Seen once the page has been open a moment: the unread dot clears next time.
  const marked = useRef(false);
  useEffect(() => {
    if (unread > 0 && !marked.current) {
      marked.current = true;
      const t = setTimeout(
        () =>
          void read()
            .unwrap()
            .catch(() => undefined),
        3000,
      );
      return () => clearTimeout(t);
    }
    return undefined;
  }, [unread, read]);
  return (
    <aside
      aria-label={c.title}
      className="flex w-full flex-col border-r border-border-light bg-white md:w-[380px] md:max-w-[400px] md:shrink-0"
    >
      <div className="flex items-baseline gap-2 px-4 pb-2 pt-3">
        <h2 className="m-0 flex-1 text-base font-semibold text-typography-900">{c.title}</h2>
        {items.length > 0 && (
          <span className="text-xs text-typography-700">
            {c.of(items.length, items.length).replace(/^\d+ of /, "")}
          </span>
        )}
      </div>
      <ul className="m-0 list-none border-t border-border-light p-0 py-1">
        {items.map(i => (
          <li key={i.id}>
            <button
              type="button"
              onClick={() => onPick(i.id)}
              aria-current={i.id === openId ? "true" : undefined}
              className={`flex w-full items-start gap-2.5 border-0 border-l-[3px] py-2.5 pl-[13px] pr-4 text-left ${
                i.id === openId ? "border-primary-500 bg-[#edf5ff]" : "border-transparent bg-white"
              }`}
            >
              <Avatar name={i.from.name} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-typography-900">
                  {i.question.text}
                </div>
                <div className="truncate text-xs text-typography-700">
                  {i.sentBack ? `${c.sentBackBadge} · ` : ""}
                  {i.chain.filter(Boolean).join(" → ")} · {i.ideaTitle}
                </div>
              </div>
              <span className="whitespace-nowrap text-xs text-[#6f6f6f]">
                {c.ago(i.heldSince).replace(" ago", "")}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <section className="flex flex-col border-t border-border-light">
        <div className="flex items-baseline gap-2 px-4 pb-1 pt-3">
          <h2 className="m-0 flex-1 text-sm font-semibold text-typography-700">{c.updates}</h2>
          {unread > 0 && (
            <button
              type="button"
              className={linkButton}
              disabled={reading.isLoading}
              onClick={() => read()}
            >
              {c.markRead}
            </button>
          )}
        </div>
        {updates.length === 0 ? (
          <p className="m-0 px-4 pb-3 text-[13px] text-typography-700">{c.noUpdates}</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {updates.map(u => (
              <li key={u.id} className="flex items-center gap-3 px-4 py-2 text-[13px]">
                <span
                  aria-hidden
                  className={`size-2 shrink-0 rounded-full ${u.unread ? "bg-primary-500" : "bg-[#c6c6c6]"}`}
                />
                {u.ideaId ? (
                  <Link
                    to={hubPath.idea(u.ideaId)}
                    className={`min-w-0 flex-1 truncate no-underline ${
                      u.unread ? "font-medium text-typography-900" : "text-typography-700"
                    }`}
                  >
                    {u.text}
                  </Link>
                ) : (
                  <span className="min-w-0 flex-1 truncate">{u.text}</span>
                )}
                <span className="whitespace-nowrap text-xs text-[#6f6f6f]">
                  {c.ago(u.createdAt).replace(" ago", "")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="m-0 mt-auto border-t border-border-light px-4 py-2.5 text-xs text-typography-700">
        {c.dailyEmail}
      </p>
    </aside>
  );
};
