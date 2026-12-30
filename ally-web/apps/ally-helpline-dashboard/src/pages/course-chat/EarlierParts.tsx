import { FC, useState } from "react";

import { useTranslation } from "react-i18next";

import { Button } from "@ally-ui-mono/design-system";
import { TrackDetailItem, TrackItemStatus } from "@types";

export interface ChatSection {
  id: string;
  title: string;
  items: TrackDetailItem[];
}

const PartRow: FC<{ item: TrackDetailItem; onOpen: (itemId: string) => void }> = ({
  item,
  onOpen,
}) => {
  const { t } = useTranslation();
  return (
    <Button
      variant="secondary"
      size="sm"
      align="start"
      fullWidth
      onClick={() => onOpen(item.id)}
      data-testid="earlier-part"
    >
      {item.status === TrackItemStatus.COMPLETED ? (
        <span aria-hidden className="text-success-800">
          {"\u2713"}
        </span>
      ) : (
        <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-0.5 text-xs">
          {t("courseChat.notDoneYet")}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate text-left">{item.title}</span>
      <span className="shrink-0 text-xs">{t("courseChat.openAgain")}</span>
    </Button>
  );
};

/** A section the conversation has moved past: one line, opened to see (and reopen) its parts. */
const SectionRow: FC<{
  section: ChatSection;
  number: number;
  onOpen: (itemId: string) => void;
}> = ({ section, number, onOpen }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const allDone = section.items.every(item => item.status === TrackItemStatus.COMPLETED);
  return (
    <div className="flex flex-col gap-2" data-testid="earlier-section">
      <Button
        variant="secondary"
        size="sm"
        align="start"
        fullWidth
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {allDone ? (
          <span aria-hidden className="text-success-800">
            {"\u2713"}
          </span>
        ) : (
          <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-0.5 text-xs">
            {t("courseChat.notDoneYet")}
          </span>
        )}
        <span className="min-w-0 flex-1 truncate text-left">
          {number}. {section.title}
        </span>
        <span className="shrink-0 text-xs">
          {t("courseChat.section.parts", { count: section.items.length })} ·{" "}
          {open ? t("courseChat.section.hide") : t("courseChat.section.show")}
        </span>
      </Button>
      {open && (
        <div className="ml-4 flex flex-col gap-2">
          {section.items.map(item => (
            <PartRow key={item.id} item={item} onOpen={onOpen} />
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * What the conversation has already been through, kept short: each earlier section is one line,
 * and only the current section's earlier parts are listed. A long course never opens on a wall
 * of rows.
 */
export const EarlierParts: FC<{
  sections: ChatSection[];
  currentItemId: string;
  onOpen: (itemId: string) => void;
}> = ({ sections, currentItemId, onOpen }) => {
  const sectionIndex = sections.findIndex(s => s.items.some(i => i.id === currentItemId));
  if (sectionIndex < 0) return null;
  const here = sections[sectionIndex];
  const before = here.items.slice(
    0,
    here.items.findIndex(i => i.id === currentItemId),
  );
  if (sectionIndex === 0 && before.length === 0) return null;
  return (
    <div className="ml-9 flex flex-col gap-2">
      {sections.slice(0, sectionIndex).map((section, index) => (
        <SectionRow key={section.id} section={section} number={index + 1} onOpen={onOpen} />
      ))}
      {before.map(item => (
        <PartRow key={item.id} item={item} onOpen={onOpen} />
      ))}
    </div>
  );
};
