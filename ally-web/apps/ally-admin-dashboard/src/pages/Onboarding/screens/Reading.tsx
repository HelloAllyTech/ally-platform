import React, { useEffect, useState } from "react";

import {
  Orb,
  PrimaryAction,
  Progress,
  ToggleChip,
  useEnterToSubmit,
} from "@ally-ui-mono/design-system";

import { ChoosePages } from "../ChoosePages";
import { COPY, fill } from "../copy";
import { FindingLine } from "../parts";

import type { BotDraftView } from "../types";
import type { ReadingProgress } from "../useBotDraftSession";

const MAX_PAGES = 50;

// ── 2. Reading your website ───────────────────────────────────────────────

export const ReadingScreen: React.FC<{
  view: BotDraftView;
  reading: ReadingProgress;
  onDone: () => void;
}> = ({ view, reading, onDone }) => {
  const [slow, setSlow] = useState(false);
  // "Read everything · Choose pages" (chunk 20a-2): a website's draft can choose while it reads.
  const [choosing, setChoosing] = useState(false);
  const running = view.crawl.status === "running" && !reading.done;
  useEffect(() => {
    if (!running) return undefined;
    const timer = setTimeout(() => setSlow(true), 45_000);
    return () => clearTimeout(timer);
  }, [running]);
  const read = Math.max(reading.read, view.crawl.pagesRead);
  const done =
    reading.done ??
    (view.crawl.finishedAt && view.crawl.startedAt
      ? {
          n: view.crawl.pagesRead,
          seconds: Math.max(
            1,
            Math.round(
              (Date.parse(view.crawl.finishedAt) - Date.parse(view.crawl.startedAt)) / 1000,
            ),
          ),
        }
      : null);
  const domain = reading.domain ?? view.crawl.domain ?? "";
  useEnterToSubmit(onDone, Boolean(done));
  // Uploads (Q3-fast): "Reading your documents…" until they're read; the step then moves on to
  // what we learned, so the owner is never asked for the same file again.
  if (!view.source.website) {
    return (
      <>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <Orb size={44} working />
          <span className="ds-type-label text-ds-muted">{COPY.reading.documentsTitle}</span>
        </div>
        <h1 className="ds-type-h1 ally-flush" data-testid="reading-documents">
          {COPY.reading.documentsStatus}
        </h1>
        <p className="ds-type-caption text-ds-muted" aria-live="polite">
          {COPY.reading.documentsHint}
        </p>
        {reading.findings.length > 0 && (
          <ul className="ally-findings" aria-live="polite">
            {reading.findings.map((line, i) => (
              <FindingLine key={line} index={i}>
                {line}
              </FindingLine>
            ))}
          </ul>
        )}
      </>
    );
  }
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <Orb size={44} working={!done} />
        <span className="ds-type-label text-ds-muted">{COPY.reading.title}</span>
      </div>
      <h1 className="ds-type-h1 ally-flush">
        {done ? fill(COPY.reading.done, done) : fill(COPY.reading.status, { domain })}
      </h1>
      <div aria-live="polite" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div
          style={{ display: "flex", justifyContent: "space-between" }}
          className="ds-type-caption text-ds-muted"
        >
          <span>{fill(COPY.reading.progress, { n: read })}</span>
          <span className="ds-type-label text-ds-muted" aria-hidden="true">
            {read}/{MAX_PAGES}
          </span>
        </div>
        <Progress
          value={(100 * (done ? MAX_PAGES : Math.min(read, MAX_PAGES))) / MAX_PAGES}
          label={COPY.reading.title}
        />
        {slow && !done && (
          <p className="ds-type-caption text-ds-muted">{COPY.reading.takingLong}</p>
        )}
      </div>
      {view.source.website &&
        (choosing ? (
          <ChoosePages draftId={view.id} onClose={() => setChoosing(false)} />
        ) : (
          <div className="ally-btn-row" role="group" aria-label={COPY.pages.title}>
            <ToggleChip selected onClick={() => setChoosing(false)}>
              {COPY.pages.readEverything}
            </ToggleChip>
            <ToggleChip onClick={() => setChoosing(true)}>{COPY.pages.choosePages}</ToggleChip>
          </div>
        ))}
      {reading.findings.length > 0 && (
        <ul className="ally-findings" aria-live="polite">
          {reading.findings.map((line, i) => (
            <FindingLine key={line} index={i}>
              {line}
            </FindingLine>
          ))}
        </ul>
      )}
      {done && Boolean(view.crawl.notRead?.length) && (
        <section data-testid="not-read" aria-labelledby="not-read-title">
          <p id="not-read-title" className="ds-type-label text-ds-muted">
            {COPY.reading.notRead}
          </p>
          <p className="ds-type-caption text-ds-muted">{COPY.reading.notReadHint}</p>
          <ul className="ds-type-caption text-ds-muted">
            {view.crawl.notRead!.map(page => (
              <li key={page.url}>{page.title ? `${page.title} (${page.url})` : page.url}</li>
            ))}
          </ul>
        </section>
      )}
      {done && (
        <PrimaryAction enterHint={COPY.frame.enterHint} onClick={onDone}>
          {COPY.frame.readingDone}
        </PrimaryAction>
      )}
    </>
  );
};
