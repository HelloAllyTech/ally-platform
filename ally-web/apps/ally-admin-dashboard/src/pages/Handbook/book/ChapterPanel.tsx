import React, { useEffect, useState } from "react";

import { toast } from "sonner";

import { SidePanel } from "@ally-ui-mono/design-system";
import { Switch } from "@ally-ui-mono/ui-shared";
import {
  useGetHandbookChapterQuery,
  useSetHandbookChangeGradeMutation,
  useSetHandbookChapterHiddenMutation,
  type HandbookChapter,
} from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { ContentSwitcher } from "@components/design-system-v2/adapters/Controls";
import { Dropdown as CarbonDropdown } from "@components/design-system-v2/adapters/Controls";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";
import { en } from "@constants";

import { shortDate } from "../handbookRun";
import { HelpTip } from "../HelpTip";
import { ChapterPreview } from "./ChapterPreview";

const OVERRIDES = ["small", "meaningful", "major"] as const;
type Override = (typeof OVERRIDES)[number];

interface ChapterPanelProps {
  slug: string;
  /** The open chapter, or null when closed. */
  nodeId: string | null;
  onClose: () => void;
}

/**
 * One chapter, in a side panel (PLAN §10.5): Hide chapter / Show again (instant, reversible), what
 * changed last and how big readers are told it was (the override), the reader preview in light or
 * dark, and every revision. This is the AI-written handbook text, which the admin may read; nothing
 * here shows a key point or where it came from.
 */
export const ChapterPanel: React.FC<ChapterPanelProps> = ({ slug, nodeId, onClose }) => {
  const copy = en.handbook.chapter;
  const query = useGetHandbookChapterQuery({ slug, nodeId: nodeId ?? "" }, { skip: !nodeId });
  const chapter = nodeId && query.data?.id === nodeId ? query.data : undefined;

  return (
    <SidePanel
      open={nodeId !== null}
      onOpenChange={open => {
        if (!open) onClose();
      }}
      title={chapter?.title ?? ""}
      size="lg"
    >
      <div className="flex flex-col gap-6 p-4" data-testid="handbook-chapter-panel">
        {query.isFetching && !chapter ? (
          <SkeletonText paragraph lineCount={8} />
        ) : query.isError || !chapter ? (
          <div role="alert" className="flex flex-col items-start gap-2">
            <p className="text-sm text-typography-900">{copy.loadFailed}</p>
            <Button kind="tertiary" size="sm" onClick={() => void query.refetch()}>
              {copy.retry}
            </Button>
          </div>
        ) : (
          <ChapterDetail slug={slug} chapter={chapter} />
        )}
      </div>
    </SidePanel>
  );
};

const ChapterDetail: React.FC<{ slug: string; chapter: HandbookChapter }> = ({ slug, chapter }) => {
  const copy = en.handbook.chapter;
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [hideFailed, setHideFailed] = useState(false);
  const [gradeFailed, setGradeFailed] = useState(false);
  const [gradeNote, setGradeNote] = useState<string | null>(null);
  const [setHidden, hiddenState] = useSetHandbookChapterHiddenMutation();
  const [setGrade, gradeState] = useSetHandbookChangeGradeMutation();

  useEffect(() => {
    setGradeNote(null);
    setGradeFailed(false);
    setHideFailed(false);
  }, [chapter.id]);

  const newest = chapter.history[0] ?? null;
  const level = chapter.level ? (en.handbook.outline.levels[chapter.level] ?? chapter.level) : null;

  const toggleHidden = () => {
    setHideFailed(false);
    const hidden = !chapter.hidden;
    setHidden({ slug, nodeId: chapter.id, hidden })
      .unwrap()
      .then(() => toast.success(hidden ? copy.hiddenToast : copy.shownToast))
      .catch(() => setHideFailed(true));
  };

  return (
    <>
      <div className="flex flex-col gap-2">
        <p className="text-xs text-typography-600">
          {copy.meta(level, chapter.readingMinutes, chapter.revision)}
        </p>
        {chapter.hidden && (
          <p className="text-sm text-typography-900" data-testid="handbook-chapter-hidden">
            {copy.hiddenNote}
          </p>
        )}
        <div className="flex items-center gap-2">
          <Button
            kind={chapter.hidden ? "primary" : "danger--tertiary"}
            size="sm"
            disabled={hiddenState.isLoading}
            onClick={toggleHidden}
            data-testid="handbook-chapter-hide"
          >
            {chapter.hidden ? copy.show : copy.hide}
          </Button>
          <HelpTip text={copy.hideTip} name={copy.hide} />
        </div>
        {hideFailed && (
          <p role="alert" className="text-sm text-typography-900">
            {copy.hideFailed}
          </p>
        )}
      </div>

      {chapter.revision === null ? (
        <p className="text-sm text-typography-700">{copy.notWritten}</p>
      ) : (
        <>
          {newest && (
            <section
              className="flex flex-col gap-2"
              aria-label={copy.gradeHeading}
              data-testid="handbook-grade"
            >
              {chapter.lastChange?.whatChanged && (
                <p className="text-sm text-typography-800">{chapter.lastChange.whatChanged}</p>
              )}
              <span className="flex items-center gap-1 text-xs text-typography-600">
                {copy.gradeHeading}
                <HelpTip text={copy.gradeTip} name={copy.gradeHeading} />
              </span>
              {newest.grade === "new" ? (
                <p className="text-sm text-typography-700">{copy.gradeFirst}</p>
              ) : (
                <div className="max-w-[16rem]">
                  <CarbonDropdown
                    id={`handbook-grade-${chapter.id}`}
                    titleText={copy.gradeLabel(newest.revision)}
                    hideLabel
                    label={copy.gradeLabel(newest.revision)}
                    items={[...OVERRIDES]}
                    itemToString={(item: Override | null) =>
                      item ? (en.handbook.grades[item] ?? item) : ""
                    }
                    selectedItem={newest.grade as Override}
                    disabled={gradeState.isLoading}
                    onChange={({ selectedItem }: { selectedItem: Override | null }) => {
                      if (!selectedItem || selectedItem === newest.grade) return;
                      setGradeFailed(false);
                      setGradeNote(null);
                      setGrade({
                        slug,
                        nodeId: chapter.id,
                        revision: newest.revision,
                        grade: selectedItem,
                      })
                        .unwrap()
                        .then(result => setGradeNote(result.gradeNote ?? null))
                        .catch(() => setGradeFailed(true));
                    }}
                  />
                </div>
              )}
              {gradeNote && (
                <p
                  role="status"
                  className="text-sm text-typography-800"
                  data-testid="handbook-grade-note"
                >
                  {gradeNote}
                </p>
              )}
              {gradeFailed && (
                <p role="alert" className="text-sm text-typography-900">
                  {copy.gradeFailed}
                </p>
              )}
            </section>
          )}

          <section className="flex flex-col gap-3" aria-label={copy.previewHeading}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex flex-col">
                <span className="text-sm text-typography-900">{copy.previewHeading}</span>
                <span className="text-xs text-typography-600">{copy.previewNote}</span>
              </span>
              <div className="w-[12rem]">
                <ContentSwitcher
                  size="sm"
                  selectedIndex={theme === "dark" ? 1 : 0}
                  onChange={({ name }: { name?: string | number }) =>
                    setTheme(name === "dark" ? "dark" : "light")
                  }
                  aria-label={copy.themeLabel}
                >
                  <Switch name="light" text={copy.light} />
                  <Switch name="dark" text={copy.dark} />
                </ContentSwitcher>
              </div>
            </div>
            <div className="border border-neutral-200">
              <ChapterPreview chapter={chapter} theme={theme} />
            </div>
          </section>

          <section className="flex flex-col gap-2" aria-label={copy.historyHeading}>
            <h3 className="text-sm text-typography-900">{copy.historyHeading}</h3>
            <ol className="flex flex-col gap-2" data-testid="handbook-chapter-history">
              {chapter.history.map(entry => (
                <li key={entry.revision} className="flex flex-col border-b border-neutral-100 pb-2">
                  <span className="text-sm text-typography-900">
                    {copy.revision(entry.revision)} ·{" "}
                    {en.handbook.grades[entry.grade] ?? entry.grade} · {shortDate(entry.at)}
                  </span>
                  <span className="text-xs text-typography-700">
                    {entry.whatChanged ?? copy.noWhatChanged}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
    </>
  );
};
