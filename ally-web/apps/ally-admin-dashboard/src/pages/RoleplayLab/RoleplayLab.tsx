import React, { useState } from "react";

import { RoomAudioRenderer, RoomContext } from "@livekit/components-react";
import { Link, useSearchParams } from "react-router-dom";

import { Button, Input } from "@ally-ui-mono/design-system";
import { useGetRoleplayLabRoleplaysQuery, type RoleplayLabRoleplay } from "@api";
import { ConnectClaudeCodeMoved } from "@components/connect-claude-code-moved";
import { en, ROUTES } from "@constants";

import { BuildView } from "./BuildView";
import { CallScreen } from "./CallScreen";
import { IngredientsView } from "./IngredientsView";
import { JoinScreen } from "./JoinScreen";
import { ErrorNote } from "./LabPanels";
import { roleplayMatches } from "./labSearch";
import { ReleasesView } from "./ReleasesView";
import { ResultsScreen } from "./ResultsScreen";
import { ReviewView } from "./ReviewView";
import { RoleplayCard } from "./RoleplayCard";
import { RunDetail, RunsList } from "./RunsView";
import { TestsView } from "./TestsView";
import { useRoleplayLabSession, type UseRoleplayLabSession } from "./useRoleplayLabSession";
import { WisdomView } from "./WisdomView";

type LabView = "roleplays" | "runs" | "ingredients" | "wisdom" | "releases" | "build" | "review";
const VIEWS: LabView[] = [
  "roleplays",
  "runs",
  "ingredients",
  "wisdom",
  "releases",
  "build",
  "review",
];

/**
 * Roleplay Lab: play a roleplay written as code (ally-ai-learn `app/roleplays/`) by voice, like a
 * video call with the camera off (JoinScreen, then CallScreen), and afterwards see how it went
 * and leave feedback on the run: overall, and as comments on any words selected in its saved
 * conversation (ResultsScreen, CommentableTranscript). Staff then ask Claude
 * Code to improve a roleplay by its code (`LAB-001`), and it reads the runs and feedback through
 * the Lab's tools on the Ally MCP (a key from Connect Claude Code, in the profile menu). Each roleplay's focus skills and test cases, with their latest results, open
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
  // The roleplay whose join screen is open: Play opens it, Join call starts the session.
  const [joining, setJoining] = useState<RoleplayLabRoleplay | null>(null);
  const [params, setParams] = useSearchParams();
  const asked = params.get("view") as LabView | null;
  const view: LabView = asked && VIEWS.includes(asked) ? asked : "roleplays";
  const code = params.get("code") ?? "";
  const mine = params.get("mine") === "1";
  const runRef = params.get("run");
  const ingredient = params.get("ingredient");
  const forRoleplay = params.get("for") ?? "";
  const testsFor = params.get("tests");
  const buildId = params.get("build");
  const reviewId = params.get("review");

  const go = (next: Record<string, string>) => setParams(next);

  return (
    <div className="py-[2px] font-primary flex flex-col gap-4">
      <div>
        <h1 className="text-2xl text-typography-900 font-secondary pb-2">{t.pageTitle}</h1>
        <p className="text-typography-500 text-sm max-w-[80ch]">{t.intro}</p>
        <Link
          to={ROUTES.COURSE_LAB}
          className="mt-1 inline-block text-sm text-primary-600 hover:underline"
          data-testid="course-lab-link"
        >
          {en.courseLab.link}
        </Link>
      </div>
      {inSession ? (
        <LabPlayer
          lab={lab}
          onPlayAgain={() => {
            const again = lab.roleplay;
            lab.reset();
            setJoining(again);
          }}
          onBack={() => {
            lab.reset();
            setJoining(null);
          }}
        />
      ) : joining ? (
        <JoinScreen
          roleplay={joining}
          error={lab.error}
          onJoin={microphoneId => void lab.start(joining, microphoneId ? { microphoneId } : {})}
          onCancel={() => {
            lab.reset();
            setJoining(null);
          }}
        />
      ) : (
        <>
          <ConnectClaudeCodeMoved />
          <div role="tablist" aria-label={t.pageTitle} className="flex flex-wrap gap-1">
            {VIEWS.map(item => (
              <Button
                key={item}
                role="tab"
                aria-selected={view === item}
                variant={view === item ? "primary" : "secondary"}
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
                onPlay={setJoining}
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
          {view === "wisdom" && <WisdomView />}
          {view === "releases" && <ReleasesView />}
          {view === "build" && (
            <BuildView
              open={buildId}
              onOpen={id => go({ view: "build", build: id })}
              onOpenReview={id => go({ view: "review", review: id })}
            />
          )}
          {view === "review" && (
            <ReviewView
              open={reviewId}
              onOpen={id => go(id ? { view: "review", review: id } : { view: "review" })}
              onOpenBuild={id => go({ view: "build", build: id })}
            />
          )}
        </>
      )}
    </div>
  );
};

const Catalog: React.FC<{
  lab: UseRoleplayLabSession;
  onPlay: (roleplay: RoleplayLabRoleplay) => void;
  onSeeRuns: (code: string) => void;
  onSeeIngredients: (code: string) => void;
  onSeeTests: (code: string) => void;
}> = ({ lab, onPlay, onSeeRuns, onSeeIngredients, onSeeTests }) => {
  const t = en.roleplayLab;
  const { data, isLoading, isError, refetch } = useGetRoleplayLabRoleplaysQuery();
  const roleplays = data?.roleplays ?? [];
  const [search, setSearch] = useState("");
  const shown = roleplays.filter(roleplay => roleplayMatches(roleplay, search));
  const searching = search.trim() !== "";

  if (isLoading) return <p className="text-sm text-typography-500">{t.loading}</p>;
  if (isError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <ErrorNote>{t.loadFailed}</ErrorNote>
        <Button variant="secondary" size="md" onClick={() => refetch()}>
          {t.retry}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {lab.error && <ErrorNote>{t.errors[lab.error]}</ErrorNote>}
      {roleplays.length > 0 && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full max-w-md">
            <Input
              id="roleplay-lab-search"
              aria-label={t.search}
              placeholder={t.searchPlaceholder}
              value={search}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setSearch(event.target.value)
              }
            />
          </div>
          {searching && (
            <p role="status" className="text-xs text-typography-500 pb-2">
              {t.matchCount(shown.length, roleplays.length)}
            </p>
          )}
        </div>
      )}
      {roleplays.length === 0 ? (
        <p className="text-sm text-typography-500">{t.empty}</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-typography-500">{t.noMatch(search.trim())}</p>
      ) : (
        shown.map(roleplay => (
          <RoleplayCard
            key={roleplay.id}
            roleplay={roleplay}
            disabled={lab.phase !== "idle"}
            onPlay={onPlay}
            onSeeRuns={onSeeRuns}
            onSeeIngredients={onSeeIngredients}
            onSeeTests={onSeeTests}
          />
        ))
      )}
    </div>
  );
};

/** The session from Join on: the call, then its results. The character's voice plays throughout. */
const LabPlayer: React.FC<{
  lab: UseRoleplayLabSession;
  onPlayAgain: () => void;
  onBack: () => void;
}> = ({ lab, onPlayAgain, onBack }) => (
  <>
    {lab.room && (
      <RoomContext.Provider value={lab.room}>
        <RoomAudioRenderer />
      </RoomContext.Provider>
    )}
    {lab.phase === "ended" ? (
      <ResultsScreen lab={lab} onPlayAgain={onPlayAgain} onBack={onBack} />
    ) : (
      <CallScreen lab={lab} />
    )}
  </>
);
