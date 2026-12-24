import React, { useCallback, useEffect, useMemo } from "react";

import { RoomAudioRenderer, RoomContext } from "@livekit/components-react";
import { Room } from "livekit-client";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";

import {
  CallScreen,
  ErrorNote,
  JoinScreen,
  LabStartError,
  useLabCallSession,
} from "@ally-ui-mono/ui-shared/lib/roleplay-lab-call";
import {
  useGetLabRoleplayBriefQuery,
  useGetLabRoleplayPortraitQuery,
  useStartLabRoleplaySessionMutation,
} from "@api";
import { LIVEKIT_CONFIG, ROUTES } from "@constants";
import { useUser } from "@hooks";
import { Button } from "@src/design-system-v2/adapters/Button";
import { readTrackContext, trackHomeRoute } from "@utils";

import {
  briefToRoleplay,
  LAB_ROLEPLAY_TEXT,
  labContainerFromSearch,
  labResultsRoute,
  startRefusal,
} from "./labRoleplay";

/**
 * A released Roleplay Lab roleplay, played from Learn → Simulations (or a course): the shared
 * join and call screens (ui-shared, the same as the admin Lab's), without Behind the scenes —
 * the worker never sends a counselor's room the character's inner state. The live coach is on at
 * the start; the counselor can hide it. When the call ends, the results open.
 */
export const LabRoleplayCall: React.FC = () => {
  const navigate = useNavigate();
  const { scenarioId: rawId } = useParams<{ scenarioId: string }>();
  const [params] = useSearchParams();
  const scenarioId = Number(rawId);
  // The course, case or pathway item it is played as: that item admits it, and the call counts
  // for it. Read once per query string, so the requests below keep one stable argument.
  const search = params.toString();
  const container = useMemo(() => labContainerFromSearch(new URLSearchParams(search)), [search]);
  const { user } = useUser();
  const {
    data: brief,
    isLoading,
    isError,
  } = useGetLabRoleplayBriefQuery(
    { scenarioId, container },
    { skip: !Number.isInteger(scenarioId) },
  );
  const { data: portrait } = useGetLabRoleplayPortraitQuery(
    { scenarioId, container },
    { skip: !brief?.portrait },
  );
  const [startLabSession] = useStartLabRoleplaySessionMutation();

  const startSession = useCallback(async () => {
    try {
      const session = await startLabSession({ scenarioId, ...container }).unwrap();
      return {
        token: session.token,
        serverUrl: session.serverUrl,
        sessionId: session.scenarioSessionId,
      };
    } catch (error) {
      const words = startRefusal(error);
      throw words ? new LabStartError(words) : error;
    }
  }, [scenarioId, startLabSession, container]);
  const createRoom = useCallback(() => new Room(LIVEKIT_CONFIG), []);
  const lab = useLabCallSession({ startSession, createRoom });

  // The call is over: its results (worked out once the worker's log arrives).
  useEffect(() => {
    if (lab.phase === "ended" && lab.sessionId && !lab.error) {
      navigate(labResultsRoute(lab.sessionId), { replace: true });
    }
  }, [lab.phase, lab.sessionId, lab.error, navigate]);

  // Leaving before the call: back to the course it was opened from, else Learn.
  const trackContext = container.trackItemProgressId ? readTrackContext() : null;
  const back = () => navigate(trackContext ? trackHomeRoute(trackContext) : ROUTES.LEARN);
  const backLabel = trackContext ? LAB_ROLEPLAY_TEXT.backToCourse : LAB_ROLEPLAY_TEXT.back;

  if (isLoading) return null;
  if (isError || !brief) {
    return (
      <main className="mx-auto flex max-w-3xl flex-col gap-4 p-6 font-primary">
        <ErrorNote>{LAB_ROLEPLAY_TEXT.loadFailed}</ErrorNote>
        <div>
          <Button kind="tertiary" size="md" onClick={back}>
            {backLabel}
          </Button>
        </div>
      </main>
    );
  }

  const roleplay = briefToRoleplay(brief);
  const inCall = lab.phase !== "idle" && !(lab.phase === "ended" && lab.error);
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 font-primary sm:p-6">
      {inCall ? (
        <CallScreen
          lab={lab}
          portraitSrc={portrait ?? null}
          selfName={user?.name ?? ""}
          showBehindTheScenes={false}
        />
      ) : brief.playState === "updating" ? (
        <div className="flex flex-col gap-4">
          <h1 className="font-secondary text-2xl text-typography-900">{brief.title}</h1>
          <ErrorNote>{LAB_ROLEPLAY_TEXT.updatingLong}</ErrorNote>
          <div>
            <Button kind="tertiary" size="md" onClick={back}>
              {backLabel}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {lab.errorDetail && <ErrorNote>{lab.errorDetail}</ErrorNote>}
          <JoinScreen
            roleplay={roleplay}
            portraitSrc={portrait ?? null}
            badge={<span className="text-xs text-typography-500">{LAB_ROLEPLAY_TEXT.badge}</span>}
            error={lab.errorDetail ? null : lab.error}
            onJoin={microphoneId => void lab.start(roleplay, { microphoneId })}
            onCancel={back}
          />
        </>
      )}
      {lab.room && (
        <RoomContext.Provider value={lab.room}>
          <RoomAudioRenderer />
        </RoomContext.Provider>
      )}
    </main>
  );
};
