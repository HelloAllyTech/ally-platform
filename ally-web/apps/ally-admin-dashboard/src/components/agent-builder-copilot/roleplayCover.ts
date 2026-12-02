import type {
  DescribeImageRequest,
  DescribeImageResponse,
  GenerateImageRequest,
  GenerateImageResponse,
  GeneratedImage,
  ImageContext,
} from "@types";

/**
 * The roleplay's cover through Image Studio's roleplay_cover slot: the standard 16:9 format, a
 * description written for this roleplay's character, the automatic image check, and a library
 * character's cast sheet for a consistent face. The steps the cover field's Generate dialog takes,
 * without the dialog: describe, generate one image, wait for it, accept it.
 */

type Unwrappable<T> = { unwrap: () => Promise<T>; abort?: () => void };

export interface RoleplayCoverApi {
  describe: (request: DescribeImageRequest) => Unwrappable<DescribeImageResponse>;
  generate: (request: GenerateImageRequest) => Unwrappable<GenerateImageResponse>;
  poll: (ids: string[]) => Unwrappable<GeneratedImage[]>;
  accept: (request: { id: string }) => Unwrappable<GeneratedImage>;
  sleep: (ms: number) => Promise<void>;
}

export interface RoleplayCoverRequest {
  styleId: string;
  context: ImageContext;
  /** A Character Library character plays the client: their cast sheet keeps the face the same. */
  characterId?: string;
  slotKey?: string;
  isAborted: () => boolean;
  pollMs: number;
  maxWaitMs: number;
}

export type RoleplayCoverResult =
  | { kind: "done"; url: string; flagged: boolean }
  | { kind: "aborted" }
  | { kind: "still-running" }
  | { kind: "failed"; error: string };

export const generateRoleplayCover = async (
  api: RoleplayCoverApi,
  request: RoleplayCoverRequest,
): Promise<RoleplayCoverResult> => {
  const cast = request.characterId ? { castCharacterIds: [request.characterId] } : {};
  const described = await api
    .describe({
      slotKind: "roleplay_cover",
      styleId: request.styleId,
      context: request.context,
      ...cast,
    })
    .unwrap();
  if (request.isAborted()) return { kind: "aborted" };
  if (described.safety && described.safety.ok === false) {
    return { kind: "failed", error: described.safety.reason || "the image request was blocked" };
  }
  const started = await api
    .generate({
      slotKind: "roleplay_cover",
      ...(request.slotKey ? { slotKey: request.slotKey } : {}),
      styleId: request.styleId,
      description: described.description,
      variants: 1,
      context: request.context,
      ...cast,
    })
    .unwrap();
  const first = started.images[0];
  if (!first) return { kind: "failed", error: "no image was queued" };
  let image = first;
  const deadline = Date.now() + request.maxWaitMs;
  while ((image.status === "queued" || image.status === "running") && Date.now() < deadline) {
    await api.sleep(request.pollMs);
    if (request.isAborted()) return { kind: "aborted" };
    const [latest] = await api.poll([image.id]).unwrap();
    if (latest) image = latest;
  }
  if (request.isAborted()) return { kind: "aborted" };
  if (image.status === "queued" || image.status === "running") return { kind: "still-running" };
  if (image.status !== "succeeded" || !image.imageUrl) {
    return { kind: "failed", error: image.error || "generation failed" };
  }
  // Accepting keeps the image from the retention cleanup.
  await api
    .accept({ id: image.id })
    .unwrap()
    .catch(() => undefined);
  return { kind: "done", url: image.imageUrl, flagged: image.check ? !image.check.passed : false };
};

/** The cover on the form, when there is one: a URL. The upload field's empty value is `{}`. */
export const coverUrlOf = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";
