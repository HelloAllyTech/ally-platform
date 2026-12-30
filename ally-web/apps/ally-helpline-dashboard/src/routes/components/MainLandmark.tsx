import { createContext, FC, ReactNode, useContext } from "react";

import { useTranslation } from "react-i18next";

import { SkipLink } from "@ally-ui-mono/design-system";

/** The `id` the skip link jumps to. */
export const MAIN_CONTENT_ID = "main-content";

// True below the first `<main>`: a layout nested inside another one (a landing page that falls
// back to the signed-in app) draws a plain region and no second skip link, so a page never has two.
const InsideMain = createContext(false);

/** The "Skip to content" link. Render it before the navigation; it draws nothing inside a main region. */
export const SkipToContent: FC = () => {
  const { t } = useTranslation();
  const inside = useContext(InsideMain);
  if (inside) return null;
  return <SkipLink targetId={MAIN_CONTENT_ID}>{t("nav.skipToContent")}</SkipLink>;
};

interface MainRegionProps {
  children: ReactNode;
  className?: string;
  "data-testid"?: string;
}

/**
 * The page's one `<main>`. Pages inside it must not draw a `<main>` of their own: use a `<div>`
 * or `<section>`. A region nested inside another is a plain `<div>`.
 */
export const MainRegion: FC<MainRegionProps> = ({ children, className, "data-testid": testId }) => {
  const inside = useContext(InsideMain);
  return (
    <InsideMain.Provider value>
      {inside ? (
        <div className={className} data-testid={testId}>
          {children}
        </div>
      ) : (
        <main
          id={MAIN_CONTENT_ID}
          tabIndex={-1}
          className={`outline-none ${className ?? ""}`}
          data-testid={testId}
        >
          {children}
        </main>
      )}
    </InsideMain.Provider>
  );
};
