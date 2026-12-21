import { useCallback } from "react";

import {
  useAcceptImageMutation,
  useCreateImageJobsMutation,
  useDescribeImageMutation,
  useGetImageSlotsQuery,
  useGetImageStudioConfigQuery,
  useLazyGetCoverImageJobQuery,
  useLazyGetImageJobsQuery,
  useStartCoverImageJobMutation,
} from "@api";

import { generateRoleplayCover } from "./roleplayCover";

const COVER_POLL_MS = 3000;
/** Image generation outlasts the load balancer, so it is polled; this long at most. */
const COVER_MAX_WAIT_MS = 4 * 60 * 1000;

const errorMessage = (err: unknown): string => {
  const anyErr = err as { data?: { message?: string }; error?: string; message?: string };
  return anyErr?.data?.message || anyErr?.error || anyErr?.message || "Generation failed";
};

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export interface CoverPersona {
  name?: string;
  age?: number;
  gender?: string;
  profession?: string;
  currentLocation?: string;
  appearance?: string;
}

export interface CoverInput {
  title: string;
  description?: string;
  persona: CoverPersona;
  /** A library character whose likeness the cover keeps (Image Studio only). */
  characterId?: string;
  isAborted: () => boolean;
  /** Each request started, so the caller's Stop can cancel it. */
  track?: (request: { abort: () => void }) => void;
}

/** `studio`: made by Image Studio (the roleplay_cover slot), not the older cover job. */
export type CoverOutcome =
  | { kind: "done"; url: string; flagged: boolean; studio: boolean }
  | { kind: "aborted" }
  | { kind: "still-running"; studio: boolean }
  | { kind: "error"; error: string; forbidden: boolean };

/**
 * Makes a roleplay's cover image from its title, description and persona: with Image Studio's
 * roleplay_cover style when Image Studio is on, else with the older cover job. Never rejects; the
 * caller saves the URL on the form. Shared by the wizard's generation and its carry-on step.
 */
export const useCoverMaker = () => {
  const [startCoverJob] = useStartCoverImageJobMutation();
  const [pollCoverJob] = useLazyGetCoverImageJobQuery();
  const { data: imageStudioConfig } = useGetImageStudioConfigQuery();
  const { data: imageSlots } = useGetImageSlotsQuery(undefined, {
    skip: !imageStudioConfig?.enabled,
  });
  const [describeImage] = useDescribeImageMutation();
  const [createImageJobs] = useCreateImageJobsMutation();
  const [pollImageJobs] = useLazyGetImageJobsQuery();
  const [acceptImage] = useAcceptImageMutation();
  const coverStyleId = imageStudioConfig?.enabled
    ? imageSlots?.find(slot => slot.kind === "roleplay_cover")?.defaultStyleId
    : undefined;

  return useCallback(
    async (input: CoverInput): Promise<CoverOutcome> => {
      const { title, description, persona } = input;
      try {
        if (coverStyleId) {
          const result = await generateRoleplayCover(
            {
              describe: describeImage,
              generate: createImageJobs,
              poll: ids => pollImageJobs(ids),
              accept: acceptImage,
              sleep,
            },
            {
              styleId: coverStyleId,
              context: { title, ...(description ? { text: description } : {}), persona },
              ...(input.characterId ? { characterId: input.characterId } : {}),
              isAborted: input.isAborted,
              pollMs: COVER_POLL_MS,
              maxWaitMs: COVER_MAX_WAIT_MS,
            },
          );
          if (result.kind === "aborted") return { kind: "aborted" };
          if (result.kind === "done")
            return { kind: "done", url: result.url, flagged: !!result.flagged, studio: true };
          if (result.kind === "still-running") return { kind: "still-running", studio: true };
          return { kind: "error", error: result.error, forbidden: false };
        }
        // Image Studio off: the older cover job.
        const started = startCoverJob({
          title,
          description,
          name: persona.name,
          ...(persona.age ? { age: persona.age } : {}),
          gender: persona.gender,
          profession: persona.profession,
          currentLocation: persona.currentLocation,
        });
        input.track?.(started);
        const job = await started.unwrap();
        const deadline = Date.now() + COVER_MAX_WAIT_MS;
        let status = job;
        while (status.status === "running" && Date.now() < deadline) {
          await sleep(COVER_POLL_MS);
          if (input.isAborted()) return { kind: "aborted" };
          status = await pollCoverJob(job.jobId).unwrap();
        }
        if (input.isAborted()) return { kind: "aborted" };
        if (status.status === "succeeded" && status.imageUrl)
          return { kind: "done", url: status.imageUrl, flagged: false, studio: false };
        if (status.status === "running") return { kind: "still-running", studio: false };
        return { kind: "error", error: status.error || "generation failed", forbidden: false };
      } catch (err) {
        if (input.isAborted()) return { kind: "aborted" };
        const forbidden = (err as { status?: number })?.status === 403;
        return { kind: "error", error: errorMessage(err), forbidden };
      }
    },
    [
      coverStyleId,
      describeImage,
      createImageJobs,
      pollImageJobs,
      acceptImage,
      startCoverJob,
      pollCoverJob,
    ],
  );
};
