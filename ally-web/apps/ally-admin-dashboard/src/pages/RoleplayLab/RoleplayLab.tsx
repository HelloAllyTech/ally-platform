import React from "react";

import { RoomAudioRenderer, RoomContext } from "@livekit/components-react";

import { Button, Tag } from "@ally-ui-mono/ui-shared";
import { useGetRoleplayLabRoleplaysQuery } from "@api";
import { en } from "@constants";

import { ActivityPanel, ConversationPanel, ReportPanel } from "./LabPanels";
import { RoleplayCard } from "./RoleplayCard";
import { useRoleplayLabSession, type UseRoleplayLabSession } from "./useRoleplayLabSession";

/**
 * Roleplay Lab: play a roleplay written as code (ally-ai-learn `app/roleplays/`) by voice, and
 * watch what each of its agents does as you talk. Behind the `roleplay_lab` toggle.
 *
 * The tab knows nothing about any roleplay's design: it shows the manifest the roleplay declares,
 * the captions, and the activity log and report the worker sends (labProtocol.ts).
 */
export const RoleplayLab: React.FC = () => {
  const t = en.roleplayLab;
  const lab = useRoleplayLabSession();
  const inSession = lab.phase !== "idle" && lab.roleplay !== null;

  return (
    <div className="py-[2px] font-primary flex flex-col gap-4">
      <div>
        <h1 className="text-2xl text-typography-900 font-secondary pb-2">{t.pageTitle}</h1>
        <p className="text-typography-500 text-sm max-w-[80ch]">{t.intro}</p>
      </div>
      {inSession ? <LabPlayer lab={lab} /> : <Catalog lab={lab} />}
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

const Catalog: React.FC<{ lab: UseRoleplayLabSession }> = ({ lab }) => {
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

  return (
    <div className="flex flex-col gap-4">
      {lab.room && (
        <RoomContext.Provider value={lab.room}>
          <RoomAudioRenderer />
        </RoomContext.Provider>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-lg text-typography-900 font-secondary">{roleplay.title}</h2>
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
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:h-[calc(100dvh-280px)]">
        <ConversationPanel lines={lab.captions} />
        <ActivityPanel entries={lab.activity} />
        <ReportPanel report={lab.report} />
      </div>
    </div>
  );
};
