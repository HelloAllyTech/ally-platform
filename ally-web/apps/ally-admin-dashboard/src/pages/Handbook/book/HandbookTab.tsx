import React from "react";

import { useSearchParams } from "react-router-dom";

import { TabStrip } from "@ally-ui-mono/design-system";
import { useGetHandbookOutlineQuery } from "@api";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";
import { en } from "@constants";

import { LoadFailed } from "../LoadFailed";
import { ChapterPanel } from "./ChapterPanel";
import { FlagsInbox } from "./FlagsInbox";
import { OutlineTree } from "./OutlineTree";

import type { HandbookTabContext } from "../handbookTabs";

/**
 * The Handbook tab (PLAN §10.5): the outline as readers will get it, each chapter openable in a
 * side panel (reader preview, history, change size, hide), and the Reader flags inbox. `?view=flags`
 * opens the inbox and `?chapter=<id>` a chapter, so the Overview can link straight to either.
 */
export const HandbookTab: React.FC<HandbookTabContext> = ({ slug, overview }) => {
  const copy = en.handbook.outline;
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "flags" ? "flags" : "outline";
  const chapterId = params.get("chapter");
  const outline = useGetHandbookOutlineQuery(slug);

  const update = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  };

  const nodes = outline.data?.nodes ?? [];
  const flagsNew = overview.data?.flagsNew ?? 0;

  return (
    <div className="flex flex-col gap-5" data-testid="handbook-book">
      <div className="max-w-[24rem]">
        <TabStrip
          variant="pill"
          label={copy.switcherLabel}
          value={view}
          onValueChange={value => update("view", value === "flags" ? "flags" : null)}
          items={[
            { value: "outline", label: copy.outlineView },
            { value: "flags", label: copy.flagsView(flagsNew) },
          ]}
        />
      </div>

      {view === "outline" ? (
        outline.isLoading ? (
          <SkeletonText paragraph lineCount={6} />
        ) : outline.isError ? (
          <LoadFailed onRetry={() => void outline.refetch()} />
        ) : nodes.length === 0 ? (
          <p className="text-sm text-typography-700" data-testid="handbook-outline-empty">
            {copy.empty}
          </p>
        ) : (
          <>
            <p className="max-w-[70ch] text-sm text-typography-700">{copy.intro}</p>
            <OutlineTree nodes={nodes} onOpen={id => update("chapter", id)} />
          </>
        )
      ) : (
        <FlagsInbox
          slug={slug}
          nodes={nodes}
          onOpenChapter={id => {
            const next = new URLSearchParams(params);
            next.delete("view");
            next.set("chapter", id);
            setParams(next);
          }}
        />
      )}

      <ChapterPanel slug={slug} nodeId={chapterId} onClose={() => update("chapter", null)} />
    </div>
  );
};
