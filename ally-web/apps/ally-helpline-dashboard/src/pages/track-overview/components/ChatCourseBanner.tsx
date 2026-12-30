import { FC } from "react";

import { useTranslation } from "react-i18next";

import { Button } from "@ally-ui-mono/design-system";

interface ChatCourseBannerProps {
  onOpen: () => void;
}

/**
 * On the step-by-step course page, the way into the same course as a chat. Shown only where the
 * learner's organisation has chat courses for this course; both views share one progress.
 */
export const ChatCourseBanner: FC<ChatCourseBannerProps> = ({ onOpen }) => {
  const { t } = useTranslation();
  return (
    <section
      className="mt-4 flex flex-col gap-3 rounded-xl border border-outline-200 bg-background-0 p-4 sm:flex-row sm:items-center sm:justify-between"
      data-testid="chat-course-banner"
    >
      <div className="min-w-0">
        <h2 className="text-base font-medium text-typography-900">{t("courseChat.entry.title")}</h2>
        <p className="mt-1 text-sm text-typography-700">{t("courseChat.entry.body")}</p>
      </div>
      <div className="shrink-0">
        <Button variant="secondary" onClick={onOpen}>
          {t("courseChat.entry.open")}
        </Button>
      </div>
    </section>
  );
};
