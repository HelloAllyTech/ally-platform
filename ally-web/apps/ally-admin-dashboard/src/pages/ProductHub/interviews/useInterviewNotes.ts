import { useCallback, useMemo, useSyncExternalStore } from "react";

import { useGetRoadmapInterviewNotesQuery } from "@api";
import { useGetRoadmapPeopleQuery } from "@api/roadmapTransfers";
import { FeatureToggleKey, Permissions } from "@constants";
import { canManageRoadmap } from "@pages/Opportunity/access/access";
import { useRoadmapAccess } from "@pages/Opportunity/access/useRoadmapAccess";
import type { RoadmapInterviewNote } from "@types";
import { hasFeature, hasPermissions } from "@utils";

import { useHubSignedIn } from "../useHubSignedIn";

/**
 * The old Roadmap's interview notes, read through its own API (chunk 10e reuses it as it is: no
 * Hub table, no migration). One request for the list and every page that needs a note, so the
 * list and the open note share RTK Query's cache. The API clamps a list at 500 notes.
 */
export const NOTES_ARGS = { limit: 500 } as const;

/** Who may see Interviews: whoever could open User Interviews in the old Roadmap. */
export const canSeeInterviews = (permissions: string[], features: string[]): boolean =>
  hasPermissions(permissions, [Permissions.VIEW_PRODUCT_ROADMAP]) &&
  hasFeature(features, FeatureToggleKey.PRODUCT_ROADMAP);

export type NotesView = "all" | "mine";
export const NOTES_VIEWS: NotesView[] = ["all", "mine"];

// The chosen view, shared by the desktop panel, the phone drawer and the phone list.
let currentView: NotesView = "all";
const listeners = new Set<() => void>();
export const useNotesView = (): [NotesView, (v: NotesView) => void] => {
  const view = useSyncExternalStore(
    cb => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => currentView,
  );
  const set = useCallback((v: NotesView) => {
    currentView = v;
    listeners.forEach(l => l());
  }, []);
  return [view, set];
};

/** The first word of a name: the boards write "8 Dec · Ankita". */
const firstName = (name: string | undefined) => name?.trim().split(/\s+/)[0] || null;

export const useInterviewNotes = () => {
  const { permissions, features } = useRoadmapAccess();
  const { userId: me } = useHubSignedIn();
  const allowed = canSeeInterviews(permissions, features);
  const notes = useGetRoadmapInterviewNotesQuery(NOTES_ARGS, { skip: !allowed });
  const people = useGetRoadmapPeopleQuery(undefined, { skip: !allowed });

  const names = useMemo(
    () => new Map((people.data?.people ?? []).map(p => [p.id, p.name])),
    [people.data],
  );
  const canWrite = hasPermissions(permissions, [Permissions.VOTE_PRODUCT_ROADMAP]);
  const canManage = canManageRoadmap(permissions, features);

  return {
    allowed,
    /** False until the signed-in person's permissions have loaded (a cold load of a Hub page). */
    accessKnown: permissions.length > 0,
    me,
    notes: notes.data?.items ?? [],
    total: notes.data?.count ?? 0,
    loaded: !!notes.data,
    fetching: notes.isFetching,
    isError: notes.isError,
    refetch: notes.refetch,
    canWrite,
    /** The author or a manager, the same rule ally-be enforces. */
    mayChange: (note: RoadmapInterviewNote) =>
      canWrite && (canManage || (me !== null && note.createdBy === me)),
    authorOf: (note: RoadmapInterviewNote) => firstName(names.get(note.createdBy)),
  };
};
