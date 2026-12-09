import React, { useMemo, useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { Modal } from "@ally-ui-mono/ui-shared";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubLeaderOption,
  type HubOpportunity,
  type HubOpportunityStatus,
  useChooseHubLeaderMutation,
  useGetHubLeaderOptionsQuery,
} from "@api/productHubRoadmap";

import { roadmapCopy as c, shortDate } from "../copy";
import { hubPath } from "../hubRoutes";

export const linkButton =
  "border-0 bg-transparent p-0 text-sm text-primary-500 underline-offset-2 hover:underline disabled:opacity-50";
export const primaryButton =
  "min-h-9 border-0 bg-primary-500 px-4 text-sm text-white hover:bg-primary-600 disabled:opacity-50";
export const secondaryButton =
  "min-h-9 border border-solid border-primary-500 bg-white px-4 text-sm text-primary-500 hover:bg-primary-50 disabled:opacity-50";

const chipTone: Record<HubOpportunityStatus, string> = {
  needs_leader: "bg-[#fff1f1] text-[#a2191f]",
  led: "bg-[#edf5ff] text-[#0043ce]",
  revisiting: "bg-[#fcf4d6] text-[#684e00]",
};

export const StatusChip: React.FC<{ status: HubOpportunityStatus }> = ({ status }) => (
  <span
    className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${chipTone[status]}`}
  >
    {c.status[status]}
  </span>
);

/** One square per needed piece: green once locked. */
export const PieceSquares: React.FC<{ locked: number; needed: number }> = ({ locked, needed }) => (
  <span className="inline-flex gap-0.5" role="img" aria-label={c.piecesAria(locked, needed)}>
    {Array.from({ length: needed }, (_, i) => (
      <span
        key={i}
        aria-hidden
        className={`inline-block size-2.5 ${i < locked ? "bg-[#24a148]" : "bg-[#e0e0e0]"}`}
      />
    ))}
  </span>
);

export const metaLine = (o: Pick<HubOpportunity, "code" | "type" | "area">) =>
  [o.code, o.type, o.area].filter(Boolean).join(" · ");

/**
 * The case first, then its evidence and who shaped it [FP-3498]: the product owner reads why it
 * matters before anything asks them to act.
 */
export const CaseBlock: React.FC<{ opportunity: HubOpportunity; large?: boolean }> = ({
  opportunity: o,
  large,
}) => {
  const people = o.shapedBy.people
    .map(p => (p.raisedIt ? `${p.name ?? "Someone"} (${c.raisedIt})` : (p.name ?? "Someone")))
    .join(", ");
  return (
    <div className="flex flex-col gap-3">
      <p
        className={`m-0 font-serif leading-relaxed text-typography-900 ${large ? "text-lg" : "text-base"}`}
        data-testid="opportunity-case"
      >
        {o.case || c.noCase}
      </p>
      <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0">
        {o.evidence.map(e => (
          <li key={e.key} className="flex flex-col gap-0.5 bg-[#f4f4f4] p-3">
            <span className="text-2xl font-light text-typography-900">{e.value}</span>
            <span className="text-xs text-typography-700">{e.label}</span>
          </li>
        ))}
      </ul>
      {o.shapedBy.people.length > 0 && (
        <p className="m-0 text-[13px] text-typography-700" data-testid="opportunity-shaped-by">
          {c.shapedBy(people, o.shapedBy.answers, o.shapedBy.days)}
        </p>
      )}
    </div>
  );
};

/** The people the decider may pick, in a small popup: suggested first, then everyone else. */
const LeaderPopup: React.FC<{
  opportunity: HubOpportunity;
  people: HubLeaderOption[];
  loading: boolean;
  open: boolean;
  saving: boolean;
  onClose: () => void;
  onMake: (userId: number, name: string | null) => void;
  /** The suggestion "Make leader" already offers: "someone else" starts on the next person. */
  suggestedId?: number | null;
}> = ({ opportunity: o, people, loading, open, saving, onClose, onMake, suggestedId }) => {
  const l = o.leader;
  const others = people.filter(p => !p.current);
  const [picked, setPicked] = useState<number | null>(null);
  const pickedId =
    picked ?? (others.find(p => p.userId !== suggestedId) ?? others[0])?.userId ?? null;
  const pickedPerson = others.find(p => p.userId === pickedId) ?? null;
  const row =
    "flex cursor-pointer items-center gap-2.5 border border-solid px-3 py-2.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary-500";
  return (
    <Modal
      open={open}
      modalHeading={l.current ? c.leader.change : c.leader.chooseOtherTitle}
      primaryButtonText={c.leader.make(pickedPerson?.name ?? "them")}
      secondaryButtonText={c.leader.cancel}
      primaryButtonDisabled={!pickedPerson || saving}
      onRequestSubmit={() => pickedPerson && onMake(pickedPerson.userId, pickedPerson.name)}
      onRequestClose={onClose}
      size="sm"
    >
      <div className="flex flex-col gap-3" data-testid="leader-popup">
        <p className="m-0 text-[14px] leading-normal text-typography-700">{c.leader.intro}</p>
        {loading ? (
          <p className="m-0 text-[13px] text-typography-700">{c.leader.loading}</p>
        ) : others.length === 0 ? (
          <p className="m-0 text-[13px] text-typography-700">{c.leader.nobody}</p>
        ) : (
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-1 p-0 text-[13px] text-typography-700">
              {others.some(p => p.suggested) ? c.leader.suggestedFrom : c.leader.others}
            </legend>
            {others.map(p => {
              const on = pickedId === p.userId;
              return (
                <label
                  key={p.userId}
                  className={`${row} ${on ? "border-primary-500 bg-[#edf5ff]" : "border-[#c6c6c6] bg-white"}`}
                >
                  <input
                    type="radio"
                    name={`leader-${o.code}`}
                    checked={on}
                    onChange={() => setPicked(p.userId)}
                  />
                  <span className="flex-1 text-[14px] text-typography-900">
                    {p.name ?? "Someone"}
                  </span>
                  {p.why && <span className="text-xs text-typography-700">{p.why}</span>}
                </label>
              );
            })}
          </fieldset>
        )}
        {pickedPerson && (
          <p className="m-0 bg-[#f4f4f4] px-3 py-2.5 text-[13px] text-typography-700">
            {c.leader.nextNamed(pickedPerson.name ?? "They")}
          </p>
        )}
        <p className="m-0 text-xs text-typography-700">
          {l.asBackup ? c.leader.asBackup : (c.leader.why[l.decider.reason] ?? "")}
        </p>
      </div>
    </Modal>
  );
};

/**
 * Who leads it, as one line at the top of the right column. When I may choose and nobody leads it:
 * "Needs a leader · Suggested: <name>", with Make leader (one click) and Choose someone else (a
 * small popup with everyone I may pick and why). Once chosen: "Led by X · Change". Otherwise: who
 * leads it, or who we're waiting on. Who may decide is unchanged (ally-be decides).
 */
export const LeaderChoice: React.FC<{ opportunity: HubOpportunity }> = ({ opportunity: o }) => {
  const l = o.leader;
  const [popup, setPopup] = useState(false);
  const wantsOptions = l.canChoose && (!l.current || popup);
  const { data, isLoading } = useGetHubLeaderOptionsQuery(o.code, { skip: !wantsOptions });
  const [choose, saving] = useChooseHubLeaderMutation();
  const people = useMemo(() => data?.people ?? [], [data]);
  const suggested = people.find(p => p.suggested && !p.current) ?? null;

  const make = async (userId: number, name: string | null) => {
    try {
      await choose({ code: o.code, leaderUserId: userId }).unwrap();
      toast.success(c.leader.done(name ?? "They"));
      setPopup(false);
    } catch (e) {
      toast.error(hubErrorMessage(e, c.leader.failed));
    }
  };

  const line = "flex flex-wrap items-center gap-x-3 gap-y-1.5 border border-solid px-4 py-3";
  const popupEl = l.canChoose && (
    <LeaderPopup
      key={popup ? "open" : "closed"}
      opportunity={o}
      people={people}
      loading={isLoading}
      open={popup}
      saving={saving.isLoading}
      onClose={() => setPopup(false)}
      onMake={(id, name) => void make(id, name)}
      suggestedId={l.current ? null : (suggested?.userId ?? null)}
    />
  );

  if (l.current) {
    return (
      <section className={`${line} border-border-light bg-white`} data-testid="opportunity-leader">
        <span className="text-sm font-semibold text-typography-900">
          {c.leader.led(l.current.name ?? "Someone")}
        </span>
        {l.canChoose && (
          <button
            type="button"
            className={`${linkButton} cursor-pointer`}
            onClick={() => setPopup(true)}
          >
            {c.leader.changeShort}
          </button>
        )}
        {l.chosenBy && (
          <span className="basis-full text-xs text-typography-700">
            {c.leader.chosenBy(l.chosenBy.name ?? "Someone", shortDate(l.chosenAt))}
          </span>
        )}
        {popupEl}
      </section>
    );
  }
  if (!l.canChoose) {
    return (
      <section className={`${line} border-[#ffd7d9] bg-[#fff1f1]`} data-testid="opportunity-leader">
        <span className="text-sm font-semibold text-[#a2191f]">{c.leader.needs}</span>
        <span className="text-[13px] text-typography-700">{c.leader.waiting(l.decider.name)}</span>
      </section>
    );
  }
  return (
    <section
      aria-label={c.leader.choose}
      className={`${line} border-[#ffd7d9] bg-[#fff1f1]`}
      data-testid="opportunity-leader"
    >
      <span className="text-sm font-semibold text-[#a2191f]">
        {suggested ? c.leader.needsSuggested(suggested.name ?? "Someone") : c.leader.needs}
      </span>
      <span className="flex flex-wrap items-center gap-3">
        {suggested && (
          <button
            type="button"
            className={`${primaryButton} min-h-8 cursor-pointer px-3`}
            disabled={saving.isLoading}
            onClick={() => void make(suggested.userId, suggested.name)}
          >
            {c.leader.makeLeader}
          </button>
        )}
        <button
          type="button"
          className={`${linkButton} cursor-pointer`}
          onClick={() => setPopup(true)}
        >
          {c.leader.chooseOther}
        </button>
      </span>
      {popupEl}
    </section>
  );
};

/** The documents, last: one row each, for whoever needs the detail [FP-2356]. */
export const DocumentList: React.FC<{ opportunity: HubOpportunity }> = ({ opportunity: o }) => {
  const locked = o.documents.filter(d => d.state === "locked").length;
  return (
    <section className="flex flex-col gap-2" data-testid="opportunity-documents">
      <h3 className="m-0 text-sm font-semibold text-typography-900">
        {c.documents.title}{" "}
        <span className="font-normal text-typography-700">
          ·{" "}
          {locked === o.documents.length
            ? c.documents.hint(o.documents.length)
            : c.documents.hintSome(locked, o.documents.length)}
        </span>
      </h3>
      <ul className="m-0 flex list-none flex-col p-0">
        {o.documents.map(d => (
          <li key={d.pieceKey} className="border-0 border-b border-solid border-border-light">
            <Link
              to={hubPath.opportunityPrd(o.code, d.pieceKey)}
              className="flex items-center gap-2 py-2 text-sm text-typography-900 no-underline hover:text-primary-500"
            >
              <span aria-hidden>{d.state === "locked" ? "🔒" : "○"}</span>
              <span className="flex-1">{d.name}</span>
              <span className="text-xs text-typography-700">
                {c.documents.row(
                  d.met,
                  d.total,
                  d.state === "locked" ? shortDate(d.lockedAt) : null,
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** The answers that shaped it, newest first. */
export const Decisions: React.FC<{
  opportunity: HubOpportunity;
  initial: number;
  title: string;
}> = ({ opportunity: o, initial, title }) => {
  const [all, setAll] = useState(false);
  const shown = all ? o.decisions : o.decisions.slice(0, initial);
  return (
    <section className="flex flex-col gap-2" data-testid="opportunity-decisions">
      <h3 className="m-0 text-sm font-semibold text-typography-900">{title}</h3>
      {shown.length === 0 ? (
        <p className="m-0 text-[13px] text-typography-700">{c.decisions.none}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {shown.map((d, i) => (
            <li key={`${d.at}-${i}`} className="flex flex-col gap-0.5 text-[13px]">
              <span className="text-typography-700">{d.question}</span>
              <span className="text-typography-900">
                <strong className="font-semibold">{d.name ?? "Someone"}</strong> · {d.answer}
              </span>
              <span className="text-xs text-[#6f6f6f]">
                {[d.piece, shortDate(d.at)].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      )}
      {o.decisions.length > initial && (
        <button
          type="button"
          className={`${linkButton} self-start`}
          onClick={() => setAll(v => !v)}
        >
          {all ? c.decisions.fewer : c.decisions.all(o.answersCount)}
        </button>
      )}
    </section>
  );
};
