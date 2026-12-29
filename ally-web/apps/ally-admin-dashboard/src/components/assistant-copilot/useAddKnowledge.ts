import { useCallback, useContext, useState } from "react";

import axios from "axios";
import { ReactReduxContext } from "react-redux";

import {
  useCreateChatbotDocumentUploadUrlMutation,
  useCreatePrivateChatbotDocumentMutation,
} from "@api";
import { en } from "@constants";

import { READING_OVER, addedSource, waitUntilRead } from "./waitUntilRead";
import { DOCUMENT_UPLOAD_FORMATS, FILE_SIZE_LIMITS } from "../../constants/file";
import {
  knowledgeFormatOf,
  uploadErrorText,
  uploadKnowledgeFile,
  uploadStep,
  websiteTitle,
} from "../knowledge-book/upload";

import type { ChatbotDocumentRow } from "../../types/chatbots";

/** The first web address in a draft, if any (what "Add … to the knowledge" offers). */
export const firstLink = (text: string): string | null =>
  /https?:\/\/[^\s<>"')]+/i.exec(text)?.[0]?.replace(/[.,;:!?]+$/, "") ?? null;

export const linkHost = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return websiteTitle(url);
  }
};

/** A document on its way in: being sent to storage, then being read into passages. */
export interface AddProgress {
  step: "uploading" | "reading";
  title: string;
}

/**
 * The composer's links and documents (Good Bots phase 3): the builder's own act adds them as this
 * bot's knowledge, through the same private-document routes as Sources, then the copilot is told
 * so it can read and use them. Resolves to the source's title, or null with `error` set.
 */
export const useAddKnowledge = (chatbotId: string) => {
  const A = en.assistantCopilot.attach;
  const [createUploadUrl] = useCreateChatbotDocumentUploadUrlMutation();
  const [createDocument] = useCreatePrivateChatbotDocumentMutation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What is happening to the thing being added, for the line shown while it happens.
  const [progress, setProgress] = useState<AddProgress | null>(null);
  // The store, read from context so a host without one (a test) simply doesn't wait.
  const store = useContext(ReactReduxContext)?.store;

  /** Waits for the source the save returned to be read, looking at this bot's sources afresh. */
  const untilRead = useCallback(
    async (saved: ChatbotDocumentRow[] | undefined, title: string) => {
      const source = addedSource(saved, title);
      if (!source || !store || READING_OVER.has(source.status)) return;
      const { chatbotsApi } = await import("@api/chatbots");
      const dispatch = store.dispatch as unknown as (action: unknown) => {
        unwrap: () => Promise<ChatbotDocumentRow[]>;
      };
      await waitUntilRead(
        () =>
          dispatch(
            chatbotsApi.endpoints.getChatbotDocuments.initiate(chatbotId, {
              forceRefetch: true,
              subscribe: false,
            }),
          ).unwrap(),
        source.id,
      );
    },
    [chatbotId, store],
  );

  const run = useCallback(async (work: () => Promise<string>): Promise<string | null> => {
    setError(null);
    setBusy(true);
    try {
      return await work();
    } catch (failure) {
      // RX1 F2: which step failed and why, or the server's own words.
      setError(uploadErrorText(failure, en.assistantCopilot.attach.failed));
      return null;
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }, []);

  const addLink = useCallback(
    (url: string) =>
      run(async () => {
        const title = websiteTitle(url);
        setProgress({ step: "reading", title });
        const saved = await createDocument({
          id: chatbotId,
          title,
          sourceType: "url",
          sourceUrl: url,
        }).unwrap();
        await untilRead(saved, title);
        return title;
      }),
    [chatbotId, createDocument, run, untilRead],
  );

  const addFile = useCallback(
    async (file: File): Promise<string | null> => {
      const format = knowledgeFormatOf(file);
      if (!format) {
        setError(A.wrongType);
        return null;
      }
      if (file.size > FILE_SIZE_LIMITS.DOCUMENT) {
        setError(A.tooLarge);
        return null;
      }
      return run(async () => {
        const title = file.name.replace(/\.[^.]+$/, "");
        setProgress({ step: "uploading", title });
        const contentType = DOCUMENT_UPLOAD_FORMATS[format].mime;
        const fileUrl = await uploadKnowledgeFile(file, contentType, {
          createUrl: () =>
            createUploadUrl({
              id: chatbotId,
              fileName: file.name,
              fileSize: file.size,
              contentType,
            }).unwrap(),
          put: (url, body, type) => axios.put(url, body, { headers: { "Content-Type": type } }),
        });
        const saved = await uploadStep("save", () =>
          createDocument({
            id: chatbotId,
            title,
            sourceType: format,
            fileUrl,
            fileName: file.name,
            contentType,
            sizeBytes: file.size,
          }).unwrap(),
        );
        setProgress({ step: "reading", title });
        await untilRead(saved, title);
        return title;
      });
    },
    [A.tooLarge, A.wrongType, chatbotId, createDocument, createUploadUrl, run, untilRead],
  );

  return { addLink, addFile, busy, progress, error, clearError: () => setError(null) };
};
