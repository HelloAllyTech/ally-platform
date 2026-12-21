import React, { useCallback, useEffect, useRef, useState } from "react";

import { CheckCircle } from "@icons";
import { Link, useNavigate, useParams } from "react-router-dom";

import { usePickRoadmapPairMutation } from "@api";
import { Button } from "@components";
import { getButtonStyles } from "@components/button/buttonStyles";
import { InlineLoading } from "@components/design-system-v2/adapters/Controls";
import { ButtonVariant } from "@components/types";
import { ROUTES, en } from "@constants";
import type { RoadmapPairPickResponse } from "@types";

import { useDocumentTitle } from "../../routes/useDocumentTitle";

const copy = () => en.roadmapPick;

/**
 * "Thu 3 Dec" from the email's `YYYY-MM-DD` day. Read as a calendar date (UTC), so a browser west
 * of India never shows the day before. Empty for anything unparseable.
 */
export const pickDateLabel = (day: string | null | undefined): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? "");
  if (!match) return "";
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(date.getTime())) return "";
  return date
    .toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    })
    .replace(",", "");
};

type PickError = { kind: "notYours" | "notFound" | "notInPair" | "failed" };

const errorOf = (error: unknown): PickError => {
  const status = (error as { status?: unknown } | null)?.status;
  if (status === 403) return { kind: "notYours" };
  if (status === 404) return { kind: "notFound" };
  if (status === 400) return { kind: "notInPair" };
  return { kind: "failed" };
};

/**
 * `/roadmap/pick/:pickId/:opportunityId` — one card from the daily email's pairs, full screen.
 *
 * Opening it IS the pick: the page records it as soon as it loads, then shows just that idea. A
 * person who isn't signed in sees the login screen at this same URL (PrivateLayout), and signing
 * in leaves them here, so the pick records then. Email link scanners can't pick for anyone: they
 * are never signed in.
 *
 * One pick per pair: "Switch" opens the other card's URL, which records that one instead (the
 * server answers `changed`). It replaces the history entry, so Back doesn't flip the pick again.
 */
export const RoadmapPickPage: React.FC = () => {
  const { pickId = "", opportunityId = "" } = useParams<{
    pickId: string;
    opportunityId: string;
  }>();
  const navigate = useNavigate();
  const [pick] = usePickRoadmapPairMutation();
  const [result, setResult] = useState<RoadmapPairPickResponse | null>(null);
  const [error, setError] = useState<PickError | null>(null);
  // One POST per card opened, even where effects run twice (React's dev double-mount).
  const sentFor = useRef<string | null>(null);

  const record = useCallback(async () => {
    setError(null);
    setResult(null);
    try {
      setResult(await pick({ pickId, opportunityId }).unwrap());
    } catch (caught) {
      setError(errorOf(caught));
    }
  }, [pick, pickId, opportunityId]);

  useEffect(() => {
    const key = `${pickId}/${opportunityId}`;
    if (!pickId || !opportunityId || sentFor.current === key) return;
    sentFor.current = key;
    void record();
  }, [pickId, opportunityId, record]);

  useDocumentTitle(result ? copy().documentTitle(result.chosen.displayCode) : undefined);

  const linkButton = (variant: (typeof ButtonVariant)[keyof typeof ButtonVariant]) =>
    `${getButtonStyles(variant)} inline-flex h-10 items-center justify-center px-4 py-2 text-base no-underline focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-500`;

  let content: React.ReactNode;
  if (error) {
    content = (
      <div className="flex flex-col gap-4 border border-border-light bg-white px-5 py-6 sm:px-8">
        <p className="m-0 text-base text-typography-primary" data-testid="pick-error">
          {copy()[error.kind]}
        </p>
        <div className="flex flex-wrap gap-3">
          {error.kind === "failed" && (
            <Button variant={ButtonVariant.PRIMARY} onClick={() => void record()}>
              {copy().retry}
            </Button>
          )}
          <Link to={ROUTES.ROADMAP} className={linkButton(ButtonVariant.TERTIARY)}>
            {copy().toRoadmap}
          </Link>
        </div>
      </div>
    );
  } else if (!result) {
    content = (
      <div className="flex min-h-[40vh] items-center justify-center" data-testid="pick-loading">
        <InlineLoading description={copy().recording} />
      </div>
    );
  } else {
    const { chosen, other, outcome } = result;
    const date = pickDateLabel(result.sentOn);
    const size = chosen.effort ? copy().sizes[chosen.effort] : null;
    const meta = [size, chosen.productGoal].filter(Boolean).join(" · ");
    const expired = outcome === "expired";
    const confirmation = expired
      ? copy().expired(date || result.sentOn)
      : outcome === "changed"
        ? copy().changed(other.displayCode)
        : copy().pickedOver(other.displayCode, other.title);

    content = (
      <>
        <p className="m-0 text-sm text-typography-secondary" data-testid="pick-label">
          {copy().label(result.slot, result.pairsThatDay, date)}
        </p>
        <article className="flex flex-col gap-4 border border-t-4 border-border-light border-t-primary-500 bg-white px-5 py-6 sm:px-8 sm:py-8">
          <span className="text-xs tabular-nums tracking-wide text-primary-700">
            {chosen.displayCode}
          </span>
          <h1 className="m-0 break-words text-2xl font-semibold leading-tight text-typography-primary sm:text-3xl">
            {chosen.title}
          </h1>
          {meta && <p className="m-0 text-sm italic text-typography-secondary">{meta}</p>}
          {chosen.body && (
            <p className="m-0 whitespace-pre-line break-words text-base leading-relaxed text-typography-primary">
              {chosen.body}
            </p>
          )}
        </article>
        <div
          role="status"
          data-testid="pick-confirmation"
          className={`flex items-start gap-2 border-l-4 px-4 py-3 text-sm ${
            expired
              ? "border-neutral-400 bg-neutral-50 text-typography-secondary"
              : "border-success-500 bg-success-50 text-typography-primary"
          }`}
        >
          {!expired && <CheckCircle size={20} aria-hidden="true" className="mt-px shrink-0" />}
          <span>{confirmation}</span>
        </div>
        <div className="flex flex-wrap gap-3">
          {!expired && (
            <Button
              variant={ButtonVariant.TERTIARY}
              onClick={() =>
                navigate(ROUTES.ROADMAP_PICK(result.pickId, other.id), { replace: true })
              }
            >
              {copy().switchTo(other.displayCode)}
            </Button>
          )}
          <Link to={ROUTES.ROADMAP_IDEA(chosen.code)} className={linkButton(ButtonVariant.PRIMARY)}>
            {copy().openInRoadmap}
          </Link>
        </div>
      </>
    );
  }

  return (
    <div className="min-h-dvh bg-neutral-50">
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-6 sm:py-12">
        <p className="m-0 text-xs uppercase tracking-[0.14em] text-typography-secondary">
          {copy().brand}
        </p>
        {content}
      </main>
    </div>
  );
};
