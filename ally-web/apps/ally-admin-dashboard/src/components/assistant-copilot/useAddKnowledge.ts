import { useCallback, useState } from "react";

import axios from "axios";

import {
  useCreateChatbotDocumentUploadUrlMutation,
  useCreatePrivateChatbotDocumentMutation,
} from "@api";
import { en } from "@constants";

import { DOCUMENT_UPLOAD_FORMATS, FILE_SIZE_LIMITS } from "../../constants/file";
import {
  knowledgeFormatOf,
  uploadErrorText,
  uploadKnowledgeFile,
  uploadStep,
  websiteTitle,
} from "../knowledge-book/upload";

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
    }
  }, []);

  const addLink = useCallback(
    (url: string) =>
      run(async () => {
        const title = websiteTitle(url);
        await createDocument({
          id: chatbotId,
          title,
          sourceType: "url",
          sourceUrl: url,
        }).unwrap();
        return title;
      }),
    [chatbotId, createDocument, run],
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
        const title = file.name.replace(/\.[^.]+$/, "");
        await uploadStep("save", () =>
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
        return title;
      });
    },
    [A.tooLarge, A.wrongType, chatbotId, createDocument, createUploadUrl, run],
  );

  return { addLink, addFile, busy, error, clearError: () => setError(null) };
};
