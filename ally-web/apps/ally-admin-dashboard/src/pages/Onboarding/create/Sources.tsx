import React, { useRef, useState } from "react";

import {
  Button,
  FileInput,
  type FileInputHandle,
  Input as DsInput,
} from "@ally-ui-mono/design-system";
import { useGetBotDraftQuery, useGetBotDraftSourcesQuery, useGetChatbotDocumentsQuery } from "@api";
import type { PendingChange } from "@api";

import { BUILD_COPY, PAUSED_REASON_COPY, PausedKind, pausedKindOf } from "./copy";
import { crawlFailureText, isCreditsRequired, codeOf, messageOf, isInternalSource } from "./logic";
import { SOURCE_ACCEPT, filesOk, readableFiles } from "./useSources";
import { isUploadFailure, uploadErrorText } from "../../../components/knowledge-book/upload";
import { TF1_COPY } from "../../AssistantHome/copy/tf1";
import { Review as KnowledgeReview } from "../../AssistantHome/sections/KnowledgeTools";
import { fill } from "../copy";

const T = BUILD_COPY.form;

/**
 * Documents staged on a live chatbot, from the pending "sources" row. One with `passages` holds the
 * passages the copilot added (Good Bots phase 2): it is named by them, not as a document.
 */
const stagedOf = (
  pending: PendingChange[],
): { id: string; title: string; status: string; passages?: number }[] => {
  const row = pending.find(p => p.field === "sources");
  return Array.isArray(row?.working)
    ? (row!.working as { id: string; title: string; status: string; passages?: number }[])
    : [];
};

/**
 * The form's Sources section: what the chatbot reads from (website and documents, each with its
 * status), and adding more. Adding needs AI (reading and indexing), so it is off at $0.
 */
export const SourcesSection: React.FC<{
  draftId: string;
  chatbotId: string | null;
  pending: PendingChange[];
  creditsOut: boolean;
  disabled?: boolean;
  addAddress: (address: string) => Promise<unknown>;
  addFiles: (files: File[]) => Promise<unknown>;
  onCreditsOut: () => void;
}> = ({
  draftId,
  chatbotId,
  pending,
  creditsOut,
  disabled,
  addAddress,
  addFiles,
  onCreditsOut,
}) => {
  const sources = useGetBotDraftSourcesQuery(draftId, { pollingInterval: 5000 });
  const documents = useGetChatbotDocumentsQuery(chatbotId ?? "", {
    skip: !chatbotId,
    pollingInterval: 8000,
  });
  const draft = useGetBotDraftQuery(draftId);
  const sitePaused: PausedKind | null = draft.data?.crawl?.pausedOutOfCredits
    ? (draft.data.crawl.pausedReason ?? "out_of_credits")
    : null;
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const fileRef = useRef<FileInputHandle>(null);
  const off = Boolean(disabled) || creditsOut;
  const staged = stagedOf(pending);
  // TF1 round 2: the setup's own working documents are not sources the owner added.
  const attached = (documents.data ?? []).filter(
    d => !d.archived && !d.isGlobal && !isInternalSource(d.title),
  );
  const crawl = sources.data?.crawl;
  const heldIds = attached
    .filter(d => d.status === "needs_review")
    .map(d => d.id)
    .join(",");

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      const result = (await action()) as {
        failure?: { errorCode: string; message: string } | null;
      };
      if (result?.failure)
        setProblem(crawlFailureText(result.failure.errorCode, result.failure.message));
      void sources.refetch();
      void documents.refetch();
      return true;
    } catch (error) {
      if (isCreditsRequired(error)) onCreditsOut();
      setProblem(
        isCreditsRequired(error)
          ? BUILD_COPY.credits.field
          : isUploadFailure(error)
            ? uploadErrorText(error, "")
            : crawlFailureText(codeOf(error), messageOf(error)),
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  const empty = !crawl?.domain && attached.length === 0 && staged.length === 0;
  // One note per reason paused here; only out of credits and no billing account ask for Ally.
  const pausedKinds = new Set<PausedKind>(
    [sitePaused, ...attached.map(d => pausedKindOf(d.statusMessage))].filter(
      (kind): kind is PausedKind => kind !== null,
    ),
  );
  const pausedNotes = [...pausedKinds]
    .map(kind => PAUSED_REASON_COPY[kind].note)
    .filter((note): note is string => Boolean(note));

  return (
    <div className="ally-build__sources" data-testid="build-sources">
      {empty && <p className="ds-type-caption text-ds-muted">{T.sourcesEmpty}</p>}
      <ul className="ally-build__list">
        {crawl?.domain && (
          <li data-testid="source-website">
            <span>{crawl.domain}</span>
            <span className="ds-type-caption text-ds-muted">
              {sitePaused
                ? PAUSED_REASON_COPY[sitePaused].site
                : crawl.status === "running"
                  ? fill(BUILD_COPY.copilot.reading, { address: crawl.domain })
                  : crawl.failure
                    ? crawlFailureText(crawl.failure.errorCode, crawl.failure.message)
                    : fill(T.pagesRead, { n: crawl.pagesRead })}
            </span>
          </li>
        )}
        {(sources.data?.queue ?? []).map(q => (
          <li key={q}>
            <span>{q}</span>
            <span className="ds-type-caption text-ds-muted">
              {fill(BUILD_COPY.copilot.queued, { address: q })}
            </span>
          </li>
        ))}
        {attached.map(d => (
          <li key={d.id}>
            <span>{d.title}</span>
            <span
              className="ds-type-caption text-ds-muted"
              data-testid={pausedKindOf(d.statusMessage) ? "source-paused" : undefined}
            >
              {(() => {
                const kind = pausedKindOf(d.statusMessage);
                return kind
                  ? PAUSED_REASON_COPY[kind].document
                  : d.status === "needs_review"
                    ? TF1_COPY.sources.held
                    : (T.fileStatus[d.status] ?? d.status);
              })()}
            </span>
          </li>
        ))}
        {staged.map(d => (
          <li key={d.id} data-testid="source-staged">
            <span>{d.passages === undefined ? d.title : T.stagedPassages(d.passages)}</span>
            <span className="ds-type-caption text-ds-muted">{T.fileStatus.staged}</span>
          </li>
        ))}
      </ul>
      {/* TF1 F4: a file held for personal details is approved here, where it was added. */}
      {chatbotId && heldIds && (
        <KnowledgeReview
          botId={chatbotId}
          canEdit={!disabled}
          canManage={!disabled}
          heldIds={heldIds}
        />
      )}
      {creditsOut && <p className="ds-type-caption text-ds-muted">{BUILD_COPY.credits.field}</p>}
      {pausedNotes.length > 0 && (
        <p className="ds-type-caption text-ds-muted" role="status" data-testid="sources-paused">
          {pausedNotes.join(" ")}
        </p>
      )}
      <form
        className="ally-build__row"
        onSubmit={async event => {
          event.preventDefault();
          if (!address.trim() || busy || off) return;
          if (await run(() => addAddress(address))) setAddress("");
        }}
      >
        <label className="sr-only" htmlFor={`${draftId}-address`}>
          {T.addressLabel}
        </label>
        <DsInput
          id={`${draftId}-address`}
          inputMode="url"
          placeholder={BUILD_COPY.start.addressPlaceholder}
          value={address}
          disabled={off}
          onChange={e => setAddress(e.target.value)}
        />
        <Button variant="secondary" type="submit" disabled={off || busy || !address.trim()}>
          {T.addAddress}
        </Button>
      </form>
      <FileInput
        ref={fileRef}
        multiple
        accept={SOURCE_ACCEPT}
        data-testid="sources-upload"
        onFiles={picked => {
          const { files, leftOut } = readableFiles(picked);
          if (!filesOk(files)) {
            setProblem(BUILD_COPY.start.fileLimits);
            return;
          }
          void run(() => addFiles(files)).then(added => {
            if (added && leftOut.length)
              setProblem(fill(BUILD_COPY.start.leftOut, { names: leftOut.join(", ") }));
          });
        }}
      />
      <Button
        variant="ghost"
        disabled={off || busy || !chatbotId}
        onClick={() => fileRef.current?.open()}
      >
        {T.addFiles}
      </Button>
      {problem && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
};
