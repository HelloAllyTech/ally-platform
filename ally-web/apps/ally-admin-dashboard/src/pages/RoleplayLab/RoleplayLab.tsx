import React from "react";

import { RoomAudioRenderer, RoomContext } from "@livekit/components-react";
import { useSearchParams } from "react-router-dom";

import { Button, Tag } from "@ally-ui-mono/ui-shared";
import { useGetRoleplayLabRoleplaysQuery } from "@api";
import { en } from "@constants";

import { ConnectClaudeCode } from "./ConnectClaudeCode";
import { CopyRef } from "./CopyRef";
import { IngredientsView } from "./IngredientsView";
import { ActivityPanel, ConversationPanel, ReportPanel } from "./LabPanels";
import { ReleasesView } from "./ReleasesView";
import { RoleplayCard } from "./RoleplayCard";
import { SessionReview } from "./RunReview";
import { RunDetail, RunsList } from "./RunsView";
import { TestsView } from "./TestsView";
import { useRoleplayLabSession, type UseRoleplayLabSession } from "./useRoleplayLabSession";

type LabView = "roleplays" | "runs" | "ingredients" | "connect" | "releases";
const VIEWS: LabView[] = ["roleplays", "runs", "ingredients", "releases", "connect"];

/**
 * Roleplay Lab: play a roleplay written as code (ally-ai-learn `app/roleplays/`) by voice, watch
 * what each of its agents does as you talk, and leave feedback on the run: overall, and as comments
 * on any words selected in its saved conversation (CommentableTranscript). Staff then ask Claude
 * Code to improve a roleplay by its code (`LAB-001`), and it reads the runs and feedback through
 * the Lab's MCP. Each roleplay's focus skills and test cases, with their latest results, open
 * read-only from its card. Ingredients lists the shared building blocks roleplays are made from
 * (ally-ai-learn `app/ingredients/`), each with a doc to read. Behind the `roleplay_lab` toggle.
 *
 * Which view is open lives in the URL (`?tests=LAB-009`, `?view=runs&code=LAB-001`,
 * `?view=runs&run=LAB-001-R12`, `?view=ingredients&ingredient=ING-005`,
 * `?view=ingredients&for=LAB-001`), so a roleplay's tests, a run or an ingredient can be linked to. The tab knows nothing about any roleplay's design: it shows the
 * manifest the roleplay declares, the captions, and the activity log and report the worker sends
 * (labProtocol.ts).
 */
export const RoleplayLab: React.FC = () => {
  const t = en.roleplayLab;
  const lab = useRoleplayLabSession();
  const inSession = lab.phase !== "idle" && lab.roleplay !== null;
  const [params, setParams] = useSearchParams();
  const asked = params.get("view") as LabView | null;
  const view: LabView = asked && VIEWS.includes(asked) ? asked : "roleplays";
  const code = params.get("code") ?? "";
  const mine = params.get("mine") === "1";
  const runRef = params.get("run");
  const ingredient = params.get("ingredient");
  const forRoleplay = params.get("for") ?? "";
  const testsFor = params.get("tests");

  const go = (next: Record<string, string>) => setParams(next);

  return (
    <div className="py-[2px] font-primary flex flex-col gap-4">
      <div>
        <h1 className="text-2xl text-typography-900 font-secondary pb-2">{t.pageTitle}</h1>
        <p className="text-typography-500 text-sm max-w-[80ch]">{t.intro}</p>
      </div>
      {inSession ? (
        <LabPlayer lab={lab} />
      ) : (
        <>
          <div role="tablist" aria-label={t.pageTitle} className="flex flex-wrap gap-1">
            {VIEWS.map(item => (
              <Button
                key={item}
                role="tab"
                aria-selected={view === item}
                kind={view === item ? "primary" : "tertiary"}
                size="sm"
                onClick={() => go(item === "roleplays" ? {} : { view: item })}
              >
                {t.views[item]}
              </Button>
            ))}
          </div>
          {view === "roleplays" &&
            (testsFor ? (
              <TestsView code={testsFor} onBack={() => go({})} />
            ) : (
              <Catalog
                lab={lab}
                onSeeRuns={chosen => go({ view: "runs", code: chosen })}
                onSeeIngredients={chosen => go({ view: "ingredients", for: chosen })}
                onSeeTests={chosen => go({ tests: chosen })}
              />
            ))}
          {view === "runs" &&
            (runRef ? (
              <RunDetail
                runRef={runRef}
                onBack={() =>
                  go({ view: "runs", ...(code ? { code } : {}), ...(mine ? { mine: "1" } : {}) })
                }
              />
            ) : (
              <RunsList
                code={code}
                mine={mine}
                onFilter={next =>
                  go({
                    view: "runs",
                    ...(next.code ? { code: next.code } : {}),
                    ...(next.mine ? { mine: "1" } : {}),
                  })
                }
                onOpen={ref =>
                  go({
                    view: "runs",
                    run: ref,
                    ...(code ? { code } : {}),
                    ...(mine ? { mine: "1" } : {}),
                  })
                }
              />
            ))}
          {view === "ingredients" && (
            <IngredientsView
              open={ingredient}
              forRoleplay={forRoleplay}
              onOpen={chosen =>
                go({
                  view: "ingredients",
                  ingredient: chosen,
                  ...(forRoleplay ? { for: forRoleplay } : {}),
                })
              }
              onBack={() =>
                go({ view: "ingredients", ...(forRoleplay ? { for: forRoleplay } : {}) })
              }
              onShowAll={() => go({ view: "ingredients" })}
            />
          )}
          {view === "connect" && <ConnectClaudeCode />}
          {view === "releases" && <ReleasesView />}
        </>
      )}
    </div>
  );
};

const ErrorNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p
    role="alert"
    className="rounded-md border border-destructive-200 bg-destructive-50 px-3 py-2 text-sm text-destructive-700"
  >
    {children}
  </p>
);

const Catalog: React.FC<{
  lab: UseRoleplayLabSession;
  onSeeRuns: (code: string) => void;
  onSeeIngredients: (code: string) => void;
  onSeeTests: (code: string) => void;
}> = ({ lab, onSeeRuns, onSeeIngredients, onSeeTests }) => {
  const t = en.roleplayLab;
  const { data, isLoading, isError, refetch } = useGetRoleplayLabRoleplaysQuery();
  const roleplays = data?.roleplays ?? [];

  if (isLoading) return <p className="text-sm text-typography-500">{t.loading}</p>;
  if (isError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <ErrorNote>{t.loadFailed}</ErrorNote>
        <Button kind="tertiary" size="md" onClick={() => refetch()}>
          {t.retry}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {lab.error && <ErrorNote>{t.errors[lab.error]}</ErrorNote>}
      {roleplays.length === 0 ? (
        <p className="text-sm text-typography-500">{t.empty}</p>
      ) : (
        roleplays.map(roleplay => (
          <RoleplayCard
            key={roleplay.id}
            roleplay={roleplay}
            disabled={lab.phase !== "idle"}
            onPlay={chosen => void lab.start(chosen)}
            onSeeRuns={onSeeRuns}
            onSeeIngredients={onSeeIngredients}
            onSeeTests={onSeeTests}
          />
        ))
      )}
    </div>
  );
};

const LabPlayer: React.FC<{ lab: UseRoleplayLabSession }> = ({ lab }) => {
  const t = en.roleplayLab;
  const ended = lab.phase === "ended";
  const roleplay = lab.roleplay;
  if (!roleplay) return null;
  // What the session shows as it happens; after it, the saved run takes over once it arrives.
  const livePanels = (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:h-[calc(100dvh-280px)]">
      <ConversationPanel lines={lab.captions} />
      <ActivityPanel entries={lab.activity} />
      <ReportPanel report={lab.report} />
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      {lab.room && (
        <RoomContext.Provider value={lab.room}>
          <RoomAudioRenderer />
        </RoomContext.Provider>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg text-typography-900 font-secondary">{roleplay.title}</h2>
          {lab.run ? (
            <CopyRef value={lab.run.ref} help={t.runHelp} />
          ) : (
            roleplay.code && <CopyRef value={roleplay.code} help={t.codeHelp(roleplay.code)} />
          )}
          <Tag type={lab.phase === "live" ? "green" : "gray"} size="sm">
            {t.status[lab.phase]}
          </Tag>
        </div>
        <div className="flex items-center gap-2">
          {ended ? (
            <>
              <Button kind="tertiary" size="md" onClick={lab.reset}>
                {t.back}
              </Button>
              <Button kind="primary" size="md" onClick={() => void lab.start(roleplay)}>
                {t.playAgain}
              </Button>
            </>
          ) : (
            <>
              <Button
                kind="tertiary"
                size="md"
                disabled={lab.phase !== "live" && lab.phase !== "waiting"}
                onClick={() => void lab.toggleMic()}
              >
                {lab.micEnabled ? t.mute : t.unmute}
              </Button>
              <Button
                kind="danger"
                size="md"
                disabled={lab.phase === "starting"}
                onClick={() => void lab.stop()}
              >
                {t.end}
              </Button>
            </>
          )}
        </div>
      </div>
      {lab.error && <ErrorNote>{t.errors[lab.error]}</ErrorNote>}
      {ended && !lab.error && (
        <p className="text-sm text-typography-600">
          {lab.endedByRoleplay ? t.endedByRoleplay : t.endedByYou}
        </p>
      )}
      {!ended && <p className="text-sm text-typography-500">{t.micHint}</p>}
      {ended && !lab.error && lab.run ? (
        <SessionReview key={lab.run.ref} runRef={lab.run.ref} livePanels={livePanels} />
      ) : (
        <>
          {ended && !lab.error && <p className="text-sm text-typography-500">{t.feedbackNoRun}</p>}
          {livePanels}
        </>
      )}
    </div>
  );
};
