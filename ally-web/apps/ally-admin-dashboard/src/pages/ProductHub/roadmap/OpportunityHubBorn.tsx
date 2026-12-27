import React, { useEffect, useMemo, useRef, useState } from "react";

import { toast } from "sonner";

import {
  Button as DsButton,
  Input,
  Select,
  Textarea,
  Button,
  Dialog,
} from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubOpportunity,
  type HubStage,
  type HubStopReason,
  useGetHubCommentsQuery,
  useGetHubGoalsQuery,
  useGetHubPeopleQuery,
  useHubOpportunityActionMutation,
  usePatchHubOpportunityMutation,
  usePostHubCommentMutation,
} from "@api/productHubRoadmap";

import {
  boardCopy,
  decisionCardCopy as dc,
  liveCopy,
  parityCopy as p,
  personName,
  shortDate,
  stageLabel,
} from "../copy";
import { HubQueryState, hubWatch } from "../hubLive";
import { pickerLabeller } from "../pickerLabels";
import { OpportunityOrder } from "./OpportunityOrder";
import { ArchiveDialog, StopReasonChoice, stopLine } from "./OpportunityOutcome";
import { FoldedCard, LeaderChoice } from "./OpportunityParts";
import {
  DetailSelect,
  SIZES,
  StageStrip,
  card,
  cardHead,
  monthLabel,
  monthOptions,
} from "./OpportunityStage";
import { HubBuildCard, useSendToBuilder } from "./SendToBuilder";

/**
 * A Hub-born Opportunity's cards (chunk 10d): its stage, details, build note, menu and comments.
 * Its lifecycle lives on the Hub's own row until the cut-over; the rules are the old Roadmap's
 * (Mark released is a person's click, Not pursuing needs a reason). An imported Opportunity uses
 * the old Roadmap's own controls instead (OpportunityImported).
 */

/** Radix Select cannot hold an empty value: "nothing picked yet" is this stand-in. */
const NONE = "__none";

const stageOf = (o: HubOpportunity): HubStage => o.stage ?? "to_build";
const settled = (s: HubStage) => s === "released" || s === "not_pursuing" || s === "archived";

const useAction = (o: HubOpportunity) => {
  const [run, state] = useHubOpportunityActionMutation();
  const act = async (
    action: Parameters<typeof run>[0]["action"],
    body?: Record<string, unknown>,
    done?: string,
  ) => {
    try {
      await run({ code: o.code, action, body }).unwrap();
      if (done) toast.success(done);
      return true;
    } catch (e) {
      toast.error(hubErrorMessage(e, p.stage.failed));
      return false;
    }
  };
  return { act, busy: state.isLoading };
};

/** Only its leader marks it released (12-23); an older ally-be let whoever may edit. */
const mayRelease = (o: HubOpportunity): boolean => o.can?.release ?? !!o.can?.edit;

/** What is left before Released: mark it, or who that waits on. Null when there is nothing to say. */
const releaseLine = (o: HubOpportunity): string | null => {
  const stage = stageOf(o);
  const ready = !!o.build?.releaseReady && stage !== "released";
  if (ready && mayRelease(o)) return p.buildCard.releaseReady;
  if (!ready && (stage !== "building" || mayRelease(o) || !o.can?.edit)) return null;
  const leader = o.leader.current;
  return p.buildCard.releaseWaits(leader ? (leader.name ?? "its leader") : null, ready);
};

/** Why it is at this stage, in one line. */
const whyLine = (o: HubOpportunity): string => {
  const d = o.details;
  const stage = stageOf(o);
  // Archived after Not pursuing: why it was put aside is still why it stopped.
  const why = stopLine(d, d?.notPursuing?.reason ?? d?.stopNote);
  if (stage === "archived")
    return [p.stage.archived(shortDate(d?.archivedAt)), why].filter(Boolean).join(" ");
  if (stage === "not_pursuing" && why) return p.stage.notPursuing(why);
  if (stage === "released") return p.stage.released(shortDate(d?.releasedAt));
  if (d?.stageSetBy)
    return p.stage.setByHand(d.stageSetBy.name ?? null, shortDate(d.stageSetBy.at));
  return p.stage.worked;
};

const ReleaseLine: React.FC<{ o: HubOpportunity }> = ({ o }) => {
  const line = releaseLine(o);
  if (!line) return null;
  const mine = mayRelease(o);
  return (
    <p
      className={`m-0 text-sm ${mine ? "text-success-700" : "text-typography-700"}`}
      data-testid={mine ? "stage-release-ready" : "stage-release-waits"}
    >
      {line}
    </p>
  );
};

/**
 * The next step's buttons (12-15): as an Opportunity, Accept for building or Not pursuing…; accepted and
 * not in Builder yet, Send to Builder (Mark released stays for work built elsewhere); in Builder,
 * Mark released, leading once its pull requests have merged. In the stage card, and on the title
 * row of the Opportunity's chat-and-PRD page (`inline`).
 */
export const StageActions: React.FC<{ o: HubOpportunity; inline?: boolean }> = ({
  o,
  inline = false,
}) => {
  const stage = stageOf(o);
  const { act, busy } = useAction(o);
  const [confirming, setConfirming] = useState(false);
  const [dialog, setDialog] = useState<"notPursuing" | null>(null);
  const toBuilder = useSendToBuilder(o);
  useEffect(() => {
    if (!confirming) return undefined;
    const t = window.setTimeout(() => setConfirming(false), 5000);
    return () => window.clearTimeout(t);
  }, [confirming]);
  const canEdit = !!o.can?.edit;
  const open = stage !== "not_pursuing" && stage !== "archived";
  const self = inline ? "" : "self-start";
  const buttons = (
    <>
      {canEdit && open && stage === "to_build" && (
        <div
          className={`flex items-center gap-2 ${
            inline ? "shrink-0 max-md:w-full max-md:[&>button]:flex-1" : "flex-wrap"
          }`}
        >
          <Button
            variant="primary"
            size="sm"
            disabled={busy}
            data-testid="stage-accept"
            onClick={() => void act("stage", { stage: "accepted" }, boardCopy.panel.accepted)}
          >
            {boardCopy.panel.accept}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            data-testid="stage-not-pursuing"
            onClick={() => setDialog("notPursuing")}
          >
            {p.notPursuing.open}
          </Button>
        </div>
      )}
      {canEdit && open && !o.build && (stage === "accepted" || stage === "building") && (
        <span className={`flex ${self}`}>
          <DsButton
            disabled={busy || toBuilder.busy}
            data-testid="stage-send-to-builder"
            onClick={() => void toBuilder.send()}
          >
            {p.toBuilder.send}
          </DsButton>
        </span>
      )}
      {!inline && <ReleaseLine o={o} />}
      {mayRelease(o) && open && stage !== "released" && stage !== "to_build" && (
        <span className={`flex ${self}`}>
          <DsButton
            variant={o.build?.releaseReady ? "primary" : o.build || inline ? "secondary" : "link"}
            disabled={busy}
            data-testid="stage-mark-released"
            title={inline && o.build?.releaseReady ? p.buildCard.releaseReady : undefined}
            onClick={async () => {
              if (!confirming) return setConfirming(true);
              setConfirming(false);
              await act("mark-released", undefined, p.stage.released(null));
            }}
          >
            {confirming ? p.stage.confirmRelease : p.stage.markReleased}
          </DsButton>
        </span>
      )}
      {dialog === "notPursuing" && (
        <NotPursuingDialog
          open
          askType
          onClose={() => setDialog(null)}
          onConfirm={(reason, stopReason) =>
            act("not-pursuing", { reason, stopReason }, p.notPursuing.done)
          }
        />
      )}
    </>
  );
  // Inline (the title row): one line that never wraps. On a phone (12-18) the buttons share a
  // full-width row instead, each an equal thumb-sized part of it.
  return inline ? (
    <div
      className="flex shrink-0 items-center gap-2 max-md:w-full max-md:[&>button]:flex-1"
      data-testid="stage-actions"
    >
      {buttons}
    </div>
  ) : (
    buttons
  );
};

export const HubBornStageCard: React.FC<{
  o: HubOpportunity;
  /** False where the page's title row already carries the next step's buttons (12-15). */
  actions?: boolean;
}> = ({ o, actions = true }) => {
  const stage = stageOf(o);
  const { act, busy } = useAction(o);
  const [picking, setPicking] = useState(false);
  const canEdit = !!o.can?.edit;
  const open = stage !== "not_pursuing" && stage !== "archived";
  return (
    <section className={`${card} flex flex-col gap-3 px-5 py-4`} data-testid="opportunity-stage">
      <div className="flex items-center justify-between">
        <h2 className={cardHead}>{p.stage.title}</h2>
        {canEdit && open && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setPicking(v => !v)}
            aria-expanded={picking}
          >
            {p.stage.change}
          </Button>
        )}
      </div>
      <StageStrip stage={stage} />
      <p className="m-0 text-sm leading-normal text-typography-700" data-testid="stage-why">
        {whyLine(o)}
      </p>
      {picking && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={p.stage.pick}>
          {(["to_build", "accepted", "building"] as const).map(s => (
            <Button
              variant="secondary"
              size="sm"
              key={s}
              disabled={busy || s === stage}
              onClick={async () => {
                if (await act("stage", { stage: s }, p.stage.saved(stageLabel[s]))) {
                  setPicking(false);
                }
              }}
            >
              {stageLabel[s]}
            </Button>
          ))}
        </div>
      )}
      {actions ? <StageActions o={o} /> : <ReleaseLine o={o} />}
      <OpportunityOrder code={o.code} />
    </section>
  );
};

export const HandOverDialog: React.FC<{
  o: HubOpportunity;
  open: boolean;
  onClose: () => void;
}> = ({ o, open, onClose }) => {
  const peopleRead = useGetHubPeopleQuery(o.code, { skip: !open });
  const { data } = peopleRead;
  const { act, busy } = useAction(o);
  const people = (data?.people ?? []).filter(x => x.userId !== o.leader.current?.userId);
  const [picked, setPicked] = useState<number | null>(null);
  const person = people.find(x => x.userId === picked) ?? null;
  const labelOf = pickerLabeller(people);
  return (
    <Dialog
      open={open}
      onOpenChange={o => {
        if (!o) onClose();
      }}
      title={p.handOver.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {p.handOver.cancel}
          </Button>
          <Button
            variant="primary"
            disabled={!person || busy}
            onClick={async () => {
              if (!person) return;
              if (
                await act(
                  "leader/hand-over",
                  { toUserId: person.userId },
                  p.handOver.done(person.name ?? "They"),
                )
              ) {
                onClose();
              }
            }}
          >
            {p.handOver.confirm(person?.name ?? "them")}
          </Button>
        </>
      }
      size="sm"
    >
      <div className="flex flex-col gap-3" data-testid="hand-over-dialog">
        <p className="m-0 text-base text-typography-700">{p.handOver.intro}</p>
        <HubQueryState
          query={peopleRead}
          loading={liveCopy.peopleLoading}
          failed={liveCopy.peopleFailed}
        >
          {null}
        </HubQueryState>
        <label className="flex flex-col gap-1 text-sm text-typography-700">
          {p.handOver.pick}
          <Select
            aria-label={p.handOver.pick}
            value={picked === null ? NONE : String(picked)}
            onValueChange={v => setPicked(v === NONE ? null : Number(v))}
            options={[
              { value: NONE, label: "—" },
              ...people.map(x => ({ value: String(x.userId), label: labelOf(x) })),
            ]}
          />
        </label>
      </div>
    </Dialog>
  );
};

export const HubBornDetailsCard: React.FC<{ o: HubOpportunity }> = ({ o }) => {
  const stage = stageOf(o);
  const canEdit = !!o.can?.edit;
  const d = o.details;
  const { data: goalsData } = useGetHubGoalsQuery(undefined, { skip: !canEdit });
  const [patch, patchState] = usePatchHubOpportunityMutation();
  const { act, busy } = useAction(o);
  const [handOver, setHandOver] = useState(false);
  const raiser = o.shapedBy.people.find(x => x.raisedIt);

  const save = async (change: Parameters<typeof patch>[0]["patch"]) => {
    try {
      await patch({ code: o.code, patch: change }).unwrap();
      return true;
    } catch (e) {
      toast.error(hubErrorMessage(e, p.details.failed));
      return false;
    }
  };

  const goals = useMemo(() => {
    const list = (goalsData?.goals ?? []).map(g => ({ value: g.id, label: g.name }));
    if (d?.goal && !list.some(x => x.value === d.goal!.id)) {
      list.unshift({ value: d.goal.id, label: d.goal.name });
    }
    return [{ value: "", label: p.details.noGoal }, ...list];
  }, [goalsData, d?.goal]);

  const leader = o.leader.current;
  const summary = [
    d?.goal?.name ?? p.details.noGoal,
    d?.plannedMonth ? monthLabel(d.plannedMonth) : dc.opportunity.notPlanned,
    d?.size ? d.size.toUpperCase() : dc.opportunity.notSized,
  ].join(" · ");
  // Board F §4: the leader stays in view; goal, month, size and who raised it fold under one line.
  return (
    <>
      <section
        className={`${card} flex flex-col gap-1.5 px-5 py-4`}
        data-testid="opportunity-leader-card"
      >
        <h2 className={cardHead}>{p.details.leader}</h2>
        {settled(stage) && !leader ? (
          <span className="text-base text-typography-900">{p.details.notNeeded}</span>
        ) : (
          <LeaderChoice opportunity={o} />
        )}
        {leader && canEdit && (
          <span className="flex gap-3">
            <Button variant="ghost" size="sm" onClick={() => setHandOver(true)}>
              {p.details.handOver}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => void act("leader/remove", undefined, p.handOver.removed)}
            >
              {p.details.remove}
            </Button>
          </span>
        )}
        <HandOverDialog o={o} open={handOver} onClose={() => setHandOver(false)} />
      </section>
      <FoldedCard title={dc.opportunity.details} summary={summary} testId="opportunity-details">
        <DetailSelect
          id={`${o.code}-goal`}
          label={p.details.goal}
          value={d?.goal?.id ?? ""}
          options={goals}
          readOnly={!canEdit}
          disabled={patchState.isLoading}
          onChange={v => save({ goalId: v || null })}
        />
        <DetailSelect
          id={`${o.code}-month`}
          label={p.details.month}
          value={d?.plannedMonth ?? ""}
          options={[
            { value: "", label: p.details.noMonth },
            ...monthOptions(d?.plannedMonth ?? null).map(m => ({ value: m, label: monthLabel(m) })),
          ]}
          readOnly={!canEdit}
          disabled={patchState.isLoading}
          onChange={v => save({ plannedMonth: v || null })}
        />
        <DetailSelect
          id={`${o.code}-size`}
          label={p.details.size}
          value={d?.size ?? ""}
          options={[
            { value: "", label: p.details.noSize },
            ...SIZES.map(s => ({ value: s, label: s.toUpperCase() })),
          ]}
          readOnly={!canEdit}
          disabled={patchState.isLoading}
          onChange={v => save({ size: v || null })}
        />
        <div className="flex items-center justify-between gap-3 py-1.5 text-base">
          <span className="text-typography-700">{p.details.raisedBy}</span>
          <span className="text-typography-900">
            {personName(raiser ?? null)}{" "}
            <span className="text-typography-700">{p.details.idea}</span>
          </span>
        </div>
      </FoldedCard>
    </>
  );
};

/**
 * Build & ship for a Hub-born Opportunity (board F §4): hidden until it has a pull request or a
 * release, which a Hub-born one can't have yet, so one quiet line says when it comes back.
 */
/** 12-15: its Build card once it is in Builder; until then the stage card's button is the way. */
export const HubBornBuildCard: React.FC<{ o: HubOpportunity }> = ({ o }) => <HubBuildCard o={o} />;

export const NotPursuingDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  /** 12-25: also asks why work stops, from the list (an import's old route takes no type). */
  askType?: boolean;
  onConfirm: (reason: string, stopReason?: HubStopReason) => Promise<boolean>;
}> = ({ open, onClose, askType = false, onConfirm }) => {
  const [reason, setReason] = useState("");
  const [stopReason, setStopReason] = useState<HubStopReason | null>(null);
  const [busy, setBusy] = useState(false);
  const text = reason.trim();
  return (
    <Dialog
      open={open}
      onOpenChange={o => {
        if (!o) onClose();
      }}
      title={p.notPursuing.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {p.notPursuing.cancel}
          </Button>
          <Button
            variant="danger"
            disabled={!text || text.length > 300 || (askType && !stopReason) || busy}
            onClick={async () => {
              setBusy(true);
              const ok = await onConfirm(text, stopReason ?? undefined);
              setBusy(false);
              if (ok) {
                setReason("");
                setStopReason(null);
                onClose();
              }
            }}
          >
            {p.notPursuing.confirm}
          </Button>
        </>
      }
      size="sm"
    >
      <div className="flex flex-col gap-3" data-testid="not-pursuing-dialog">
        <p className="m-0 text-base text-typography-700">{p.notPursuing.intro}</p>
        {askType && <StopReasonChoice value={stopReason} onChange={setStopReason} />}
        <div className="flex flex-wrap gap-2">
          {p.notPursuing.templates.map(t => (
            <DsButton key={t} variant="secondary" size="sm" onClick={() => setReason(t)}>
              {t}
            </DsButton>
          ))}
        </div>
        <label className="flex flex-col gap-1 text-sm text-typography-700">
          {p.notPursuing.reason}
          <Textarea
            value={reason}
            maxLength={300}
            rows={3}
            onChange={e => setReason(e.target.value)}
          />
        </label>
      </div>
    </Dialog>
  );
};

/** The ⋯ in the header: Copy link, Hand over…, then Not pursuing… (or Reopen) and Archive. */
export const OpportunityMenu: React.FC<{
  items: ({ label: string; onSelect: () => void; danger?: boolean } | "divider")[];
  /** What a chosen action is doing ("Archiving…"): the menu waits until it's done. */
  busy?: string | null;
}> = ({ items, busy = null }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div className="relative flex items-center gap-2" ref={ref}>
      {busy && (
        <span role="status" className="text-sm text-typography-700">
          {busy}
        </span>
      )}
      <DsButton
        variant="secondary"
        size="sm"
        iconOnly
        disabled={!!busy}
        aria-label={p.menu.label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
        data-testid="opportunity-menu"
        icon={<span aria-hidden>⋯</span>}
      />
      {open && (
        <ul
          role="menu"
          className="absolute right-0 top-full z-30 m-0 mt-1 min-w-[200px] list-none border border-solid border-border-light bg-white p-1 shadow-lg"
        >
          {items.map((it, i) =>
            it === "divider" ? (
              <li key={`d${i}`} role="separator" className="my-1 h-px bg-background-tertiary" />
            ) : (
              <li key={it.label} role="none">
                <span className="flex px-ds-1 py-ds-1">
                  <DsButton
                    variant={it.danger ? "danger" : "ghost"}
                    size="sm"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      it.onSelect();
                    }}
                  >
                    {it.label}
                  </DsButton>
                </span>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
};

export const copyLink = async () => {
  try {
    await navigator.clipboard.writeText(window.location.href);
    toast.success(p.menu.copied);
  } catch {
    toast.error(p.menu.copied);
  }
};

/** The Hub-born header menu and its dialogs. */
export const HubBornMenu: React.FC<{ o: HubOpportunity }> = ({ o }) => {
  const stage = stageOf(o);
  const { act: run } = useAction(o);
  const [doing, setDoing] = useState<string | null>(null);
  const act = async (...args: Parameters<typeof run>) => {
    const label =
      args[0] === "archive"
        ? liveCopy.doing.archive
        : args[0] === "unarchive"
          ? liveCopy.doing.unarchive
          : args[0] === "reopen"
            ? liveCopy.doing.reopen
            : null;
    setDoing(label);
    try {
      return await run(...args);
    } finally {
      setDoing(null);
    }
  };
  const [dialog, setDialog] = useState<"handOver" | "notPursuing" | "archive" | null>(null);
  const canEdit = !!o.can?.edit;
  const items: React.ComponentProps<typeof OpportunityMenu>["items"] = [
    { label: p.menu.copyLink, onSelect: () => void copyLink() },
  ];
  if (canEdit) {
    if (o.leader.current)
      items.push({ label: p.menu.handOver, onSelect: () => setDialog("handOver") });
    items.push("divider");
    if (stage === "not_pursuing") {
      items.push({
        label: p.menu.reopen,
        onSelect: () => void act("reopen", undefined, p.notPursuing.reopened),
      });
    } else if (stage !== "archived") {
      items.push({
        label: p.menu.notPursuing,
        onSelect: () => setDialog("notPursuing"),
        danger: true,
      });
    }
    items.push(
      stage === "archived"
        ? {
            label: p.menu.unarchive,
            onSelect: () => void act("unarchive", undefined, p.notPursuing.unarchived),
          }
        : {
            label: p.menu.archive,
            // Released work didn't stop, and a Not pursuing one has already said why.
            onSelect: () =>
              settled(stage)
                ? void act("archive", undefined, p.notPursuing.archived)
                : setDialog("archive"),
          },
    );
  }
  return (
    <>
      <OpportunityMenu items={items} busy={doing} />
      <HandOverDialog o={o} open={dialog === "handOver"} onClose={() => setDialog(null)} />
      <NotPursuingDialog
        open={dialog === "notPursuing"}
        askType
        onClose={() => setDialog(null)}
        onConfirm={(reason, stopReason) =>
          act("not-pursuing", { reason, stopReason }, p.notPursuing.done)
        }
      />
      {dialog === "archive" && (
        <ArchiveDialog
          onClose={() => setDialog(null)}
          onConfirm={why => act("archive", why, p.notPursuing.archived)}
        />
      )}
    </>
  );
};

/** The people a comment mentions: every "@Name" still in the text. */
export const mentionsIn = (text: string, people: { userId: number; name: string | null }[]) =>
  people.filter(x => x.name && text.includes(`@${x.name}`)).map(x => x.userId);

export const HubBornComments: React.FC<{ o: HubOpportunity }> = ({ o }) => {
  const commentsRead = useGetHubCommentsQuery(o.code, hubWatch(true));
  const { data } = commentsRead;
  const { data: peopleData } = useGetHubPeopleQuery(o.code);
  const [post, state] = usePostHubCommentMutation();
  const [text, setText] = useState("");
  const comments = data?.comments ?? [];
  const send = async () => {
    const body = text.trim();
    if (!body) return;
    try {
      await post({
        code: o.code,
        body,
        mentionUserIds: mentionsIn(body, peopleData?.people ?? []),
      }).unwrap();
      setText("");
    } catch (e) {
      toast.error(hubErrorMessage(e, p.comments.failed));
    }
  };
  return (
    <section className={`${card} flex flex-col gap-3 px-5 py-4`} data-testid="opportunity-comments">
      <h2 className={cardHead}>{p.comments.title}</h2>
      {!data ? (
        <HubQueryState query={commentsRead} failed={liveCopy.commentsFailed}>
          {null}
        </HubQueryState>
      ) : comments.length === 0 ? (
        <p className="m-0 text-base text-typography-700">{p.comments.none}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {comments.map(cm => (
            <li key={cm.id} className="border-0 border-l-2 border-solid border-border-light pl-3">
              <span className="text-xs font-semibold text-typography-900">
                {cm.name ?? "Someone"}
              </span>{" "}
              <span className="text-xs text-typography-700">{shortDate(cm.createdAt)}</span>
              <p className="m-0 whitespace-pre-wrap text-base text-typography-900">{cm.body}</p>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-2">
        <Textarea
          aria-label={p.comments.placeholder}
          placeholder={p.comments.placeholder}
          value={text}
          rows={2}
          maxLength={4000}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
          }}
        />
        <div className="self-end">
          <Button
            variant="primary"
            size="sm"
            disabled={!text.trim() || state.isLoading}
            onClick={() => void send()}
          >
            {p.comments.send}
          </Button>
        </div>
      </div>
    </section>
  );
};

/** ✎ beside the title: edit it in place; a failed save keeps the text and says why [BL-0062]. */
export const TitleEdit: React.FC<{
  title: string;
  onSave: (title: string) => Promise<boolean>;
  max: number;
}> = ({ title, onSave, max }) => {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(title);
  const [busy, setBusy] = useState(false);
  useEffect(() => setValue(title), [title]);
  if (!editing) {
    return (
      <DsButton
        variant="ghost"
        size="sm"
        iconOnly
        aria-label={p.menu.editTitle}
        onClick={() => setEditing(true)}
        data-testid="opportunity-title-edit"
        icon={<span aria-hidden>✎</span>}
      />
    );
  }
  const save = async () => {
    const t = value.trim();
    if (!t || t === title) return setEditing(false);
    setBusy(true);
    const ok = await onSave(t);
    setBusy(false);
    if (ok) setEditing(false);
  };
  return (
    <span className="flex w-full flex-wrap items-center gap-2">
      <span className="min-w-0 flex-1">
        <Input
          aria-label={p.title.label}
          value={value}
          maxLength={max}
          autoFocus
          onChange={e => setValue(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter") void save();
            if (e.key === "Escape") setEditing(false);
          }}
        />
      </span>
      <Button variant="primary" size="sm" disabled={busy} onClick={() => void save()}>
        {p.title.save}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
        {p.title.cancel}
      </Button>
    </span>
  );
};

export { stageOf as hubBornStage };
