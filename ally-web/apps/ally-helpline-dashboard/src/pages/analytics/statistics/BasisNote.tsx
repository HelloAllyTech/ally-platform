import { FunctionComponent, useId, useState } from "react";

import { useTranslation } from "react-i18next";

import type { StatisticsChartBasis } from "@types";

import { useGlossary } from "./GlossaryContext";

interface BasisButtonProps {
  title: string;
  open: boolean;
  onToggle: () => void;
  panelId: string;
}

/** The small ⓘ beside a card's heading. A click, not a hover, so it works on a phone and from the keyboard. */
export const BasisButton: FunctionComponent<BasisButtonProps> = ({
  title,
  open,
  onToggle,
  panelId,
}) => {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      aria-label={t("statisticsLibrary.basis.toggleAria", { title })}
      aria-expanded={open}
      aria-controls={panelId}
      onClick={onToggle}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded hover:bg-background-secondary ${open ? "text-statistics-link" : "text-typography-500"}`}
      data-testid="statistics-basis-toggle"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5M12 8h.01" />
      </svg>
    </button>
  );
};

interface BasisPanelProps {
  basis: StatisticsChartBasis;
  id: string;
}

/**
 * What a card counts, over which dates, and the defined words it uses, in a few
 * plain lines. Each word opens its entry in the glossary, so a term has one
 * wording on every card.
 */
export const BasisPanel: FunctionComponent<BasisPanelProps> = ({ basis, id }) => {
  const { t } = useTranslation();
  const { openGlossary } = useGlossary();
  const terms = basis.terms.filter(term => term !== "learnersCounted");
  return (
    <div
      id={id}
      className="rounded-lg border border-statistics-line bg-statistics-note p-3 text-sm text-typography-700"
      data-testid="statistics-basis"
    >
      <dl className="flex flex-col gap-2">
        <div>
          <dt className="text-xs font-semibold uppercase text-typography-500">
            {t("statisticsLibrary.basis.labels.counts")}
          </dt>
          <dd>{t(`statisticsLibrary.basis.counts.${basis.counts}`)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase text-typography-500">
            {t("statisticsLibrary.basis.labels.period")}
          </dt>
          <dd>{t(`statisticsLibrary.basis.period.${basis.period}`)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase text-typography-500">
            {t("statisticsLibrary.basis.labels.who")}
          </dt>
          <dd>{t("statisticsLibrary.basis.who")}</dd>
        </div>
        {terms.length > 0 && (
          <div>
            <dt className="text-xs font-semibold uppercase text-typography-500">
              {t("statisticsLibrary.basis.labels.words")}
            </dt>
            <dd className="flex flex-col gap-1">
              {terms.map(term => (
                <p key={term} data-testid={`statistics-basis-term-${term}`}>
                  <button
                    type="button"
                    onClick={() => openGlossary(term)}
                    className="font-medium text-statistics-link underline"
                    aria-label={t("statisticsLibrary.glossary.openTerm", {
                      term: t(`statisticsLibrary.glossary.terms.${term}.title`),
                    })}
                    data-testid={`statistics-basis-more-${term}`}
                  >
                    {t(`statisticsLibrary.glossary.terms.${term}.title`)}
                  </button>
                  {": "}
                  {t(`statisticsLibrary.glossary.terms.${term}.short`)}
                </p>
              ))}
            </dd>
          </div>
        )}
      </dl>
      <button
        type="button"
        onClick={() => openGlossary()}
        className="mt-2 min-h-11 text-sm text-statistics-link underline"
        data-testid="statistics-basis-glossary"
      >
        {t("statisticsLibrary.glossary.open")}
      </button>
    </div>
  );
};

/** A heading-less version for cards that draw their own surface (the headline tiles). */
export const BasisDisclosure: FunctionComponent<{ basis: StatisticsChartBasis; title: string }> = ({
  basis,
  title,
}) => {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const { t } = useTranslation();
  return (
    <div className="mt-1 flex flex-col gap-2" data-testid="statistics-basis-disclosure">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t("statisticsLibrary.basis.toggleAria", { title })}
        onClick={() => setOpen(o => !o)}
        className="min-h-11 self-start text-sm text-statistics-link underline"
        data-testid="statistics-basis-toggle"
      >
        {t("statisticsLibrary.basis.heading")}
      </button>
      {open && <BasisPanel basis={basis} id={panelId} />}
    </div>
  );
};
