import { useCallback, useRef, useState } from "react";

import {
  useConfirmHandbookSourceMutation,
  usePresignHandbookSourceMutation,
  useRemoveHandbookSourceMutation,
  type HandbookFileType,
} from "@api";
import { en } from "@constants";

import { DEFAULT_MAX_FILE_BYTES, fileTypeOf } from "../handbookStatus";
import { putFile } from "./putFile";

/**
 * Adding documents: presign → PUT → confirm, one file at a time per slot, a few slots at once, and
 * one failed file never stops the others.
 *
 * CONFIDENTIALITY (the owner's rule). The original filename lives in THIS hook's React state and
 * nowhere else, for the life of the page:
 *  - it is read once, to pick the type from the extension and to label the row for this session;
 *  - it is never in a request: `presign` gets a type and a size, the PUT body is the bare file, and
 *    `confirm` gets only the id the server handed out;
 *  - it is never written to storage, a log, an error message or analytics. Failures are mapped to
 *    the fixed lines in `en.handbook.errors`, which never contain it.
 * After a reload the row is known only by its server label, which is intended.
 */

/** How many files go up at the same time. Enough to feel quick, few enough not to starve the page. */
const CONCURRENCY = 3;

export type UploadPhase = "preparing" | "sending" | "confirming" | "done" | "failed";

export interface UploadEntry {
  /** A local id for this attempt. Not the server's; not derived from the name. */
  key: string;
  /** SESSION ONLY. Display state: never sent, stored or logged. */
  fileName: string;
  fileType: HandbookFileType | null;
  sizeBytes: number;
  phase: UploadPhase;
  /** 0–1 while sending. */
  progress: number;
  /** Known once the server has reserved a label for it. */
  sourceId?: string;
  label?: string;
  /** A plain-language reason, when `phase` is `failed`. Never contains the filename. */
  problem?: string;
  /** The file is still held in memory, so Try again can send it afresh. */
  retryable: boolean;
}

let counter = 0;
const nextKey = () => `upload-${Date.now().toString(36)}-${++counter}`;

export const useHandbookUploads = (slug: string) => {
  const [entries, setEntries] = useState<UploadEntry[]>([]);
  const [presign] = usePresignHandbookSourceMutation();
  const [confirm] = useConfirmHandbookSourceMutation();
  const [removeSource] = useRemoveHandbookSourceMutation();

  /** The File objects, for Try again. Kept out of state: they are not display data. */
  const files = useRef(new Map<string, File>());
  const queue = useRef<string[]>([]);
  const running = useRef(0);
  const maxBytes = useRef(DEFAULT_MAX_FILE_BYTES);

  const patch = useCallback((key: string, change: Partial<UploadEntry>) => {
    setEntries(list => list.map(e => (e.key === key ? { ...e, ...change } : e)));
  }, []);

  const fail = useCallback(
    (key: string, problem: string) => patch(key, { phase: "failed", problem }),
    [patch],
  );

  /** An upload that never finished leaves a reserved, empty row on the server: clear it. */
  const discard = useCallback(
    (sourceId: string) => {
      removeSource({ slug, id: sourceId })
        .unwrap()
        .catch(() => undefined);
    },
    [removeSource, slug],
  );

  const runOne = useCallback(
    async (key: string) => {
      const file = files.current.get(key);
      if (!file) return;
      const fileType = fileTypeOf(file.name);
      if (!fileType) return fail(key, en.handbook.errors.wrongType);

      patch(key, { phase: "preparing", progress: 0, problem: undefined });

      let sourceId: string;
      let uploadUrl: string;
      let contentType: string;
      try {
        // A type and a size. There is no field in this request that could hold the name.
        const reserved = await presign({ slug, fileType, sizeBytes: file.size }).unwrap();
        sourceId = reserved.sourceId;
        uploadUrl = reserved.uploadUrl;
        contentType = reserved.contentType;
        if (reserved.maxBytes > 0) maxBytes.current = reserved.maxBytes;
        patch(key, { sourceId, label: reserved.label });
      } catch {
        return fail(key, en.handbook.errors.serverRefused);
      }

      try {
        patch(key, { phase: "sending" });
        await putFile(uploadUrl, file, contentType, fraction => patch(key, { progress: fraction }))
          .promise;
      } catch {
        discard(sourceId);
        return fail(key, en.handbook.errors.uploadFailed);
      }

      try {
        patch(key, { phase: "confirming", progress: 1 });
        await confirm({ slug, id: sourceId }).unwrap();
        patch(key, { phase: "done" });
      } catch {
        discard(sourceId);
        fail(key, en.handbook.errors.uploadFailed);
      }
    },
    [confirm, discard, fail, patch, presign, slug],
  );

  const pump = useCallback(() => {
    while (running.current < CONCURRENCY && queue.current.length > 0) {
      const key = queue.current.shift() as string;
      running.current += 1;
      void runOne(key).finally(() => {
        running.current -= 1;
        pump();
      });
    }
  }, [runOne]);

  const addFiles = useCallback(
    (picked: File[]) => {
      if (picked.length === 0) return;
      const fresh: UploadEntry[] = [];
      for (const file of picked) {
        const key = nextKey();
        const fileType = fileTypeOf(file.name);
        const base: UploadEntry = {
          key,
          fileName: file.name,
          fileType,
          sizeBytes: file.size,
          phase: "preparing",
          progress: 0,
          retryable: true,
        };
        const rejection = !fileType
          ? en.handbook.errors.wrongType
          : file.size <= 0
            ? en.handbook.errors.empty
            : file.size > maxBytes.current
              ? en.handbook.errors.tooBig(Math.round(maxBytes.current / 1024 / 1024))
              : null;
        if (rejection) {
          fresh.push({ ...base, phase: "failed", problem: rejection, retryable: false });
        } else {
          files.current.set(key, file);
          queue.current.push(key);
          fresh.push(base);
        }
      }
      // Newest first, like the server's list.
      setEntries(list => [...fresh.reverse(), ...list]);
      pump();
    },
    [pump],
  );

  const retry = useCallback(
    (key: string) => {
      if (!files.current.has(key)) return;
      queue.current.push(key);
      patch(key, { phase: "preparing", progress: 0, problem: undefined, sourceId: undefined });
      pump();
    },
    [patch, pump],
  );

  const dismiss = useCallback((key: string) => {
    files.current.delete(key);
    setEntries(list => list.filter(e => e.key !== key));
  }, []);

  return { entries, addFiles, retry, dismiss };
};

export type HandbookUploads = ReturnType<typeof useHandbookUploads>;
