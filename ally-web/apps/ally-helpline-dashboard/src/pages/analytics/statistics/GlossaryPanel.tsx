import { FunctionComponent, useEffect, useRef } from "react";

import { useTranslation } from "react-i18next";

import { GLOSSARY_TERM_ORDER } from "./GlossaryContext";

interface GlossaryPanelProps {
  /** The term to open and scroll to, when the panel was opened from a card. */
  focus?: string;
  onClose: () => void;
}

/**
 * "How Statistics counts things": every defined word once, in plain language,
 * so the same word means the same thing on every chart. Sits in the page, not
 * over it, so the person keeps their place.
 */
export const GlossaryPanel: FunctionComponent<GlossaryPanelProps> = ({ focus, onClose }) => {
  const { t } = useTranslation();
  const focused = useRef<HTMLDetailsElement | null>(null);

  useEffect(() => {
    focused.current?.scrollIntoView?.({ block: "nearest" });
  }, [focus]);

  return (
    <section
      className="flex flex-col gap-3 rounded-xl border border-statistics-line bg-white p-5 md:px-6"
      aria-label={t("statisticsLibrary.glossary.title")}
      data-testid="statistics-glossary"
    >
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-typography-900">
            {t("statisticsLibrary.glossary.title")}
          </h2>
          <p className="mt-1 text-sm text-typography-600">
            {t("statisticsLibrary.glossary.intro")}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 shrink-0 rounded border border-statistics-action bg-white px-4 text-sm font-medium text-statistics-action"
          data-testid="statistics-glossary-close"
        >
          {t("statisticsLibrary.glossary.close")}
        </button>
      </header>
      <div className="flex flex-col divide-y divide-statistics-line">
        {GLOSSARY_TERM_ORDER.map(term => (
          <details
            key={term}
            // Re-keyed with the focus so a card's link opens its term even if the panel was already open.
            open={term === focus || undefined}
            ref={term === focus ? focused : undefined}
            className="py-2"
            data-testid={`statistics-glossary-term-${term}`}
          >
            <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium text-typography-900">
              {t(`statisticsLibrary.glossary.terms.${term}.title`)}
              <span className="ml-2 font-normal text-typography-600">
                {t(`statisticsLibrary.glossary.terms.${term}.short`)}
              </span>
            </summary>
            <p className="pb-2 text-sm text-typography-700">
              {t(`statisticsLibrary.glossary.terms.${term}.body`)}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
};
