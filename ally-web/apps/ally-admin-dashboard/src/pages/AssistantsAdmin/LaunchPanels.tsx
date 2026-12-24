import React from "react";

import { Link } from "react-router-dom";

import { Tile } from "@ally-ui-mono/ui-shared";
import { useGetSwitchStatesQuery } from "@api";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import { InlineNotification } from "@components/design-system-v2/adapters/Feedback";
import { ROUTES } from "@constants";

import { assistantsAdminPath, type SectionId } from "./sections";

/**
 * Launch & data: the jobs that run outside this screen today. Nothing here changes data; it says
 * what each switch and step does, in what order, and what can't be undone. Source of truth is
 * `ally-be/docs/assistants-cutover-runbook.md`; keep the two in step.
 */

const go = (section: SectionId, view?: string) =>
  assistantsAdminPath(ROUTES.ASSISTANTS_ADMIN, section, view);

const Code: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <code className="aa-code ds-type-code">{children}</code>
);

const Block: React.FC<{ children: string }> = ({ children }) => (
  <pre className="aa-pre ds-type-code">{children}</pre>
);

const Outside: React.FC = () => (
  <InlineNotification
    kind="info"
    lowContrast
    hideCloseButton
    title="These run outside this screen."
    subtitle="Nothing on this page changes data. It tells you what to run and in what order. The runbook has not been run against production yet, so rehearse it on a copy first."
  />
);

/* ---------- Kill switches ---------- */

/**
 * FX21 (TA-9): the list comes from the server's one switch catalogue (`switch-catalogue.ts`), with
 * each switch's default and its state in this environment, so this page can't drift from the code.
 */
export const SwitchesPanel: React.FC = () => {
  const { data: groups, isLoading, isError } = useGetSwitchStatesQuery();
  return (
    <div className="aa-launch" data-testid="aa-switches">
      <Outside />
      <div className="aa-launch__lede ds-type-body-compact">
        Every switch is on unless a row says otherwise.{" "}
        <Tag type="blue" size="sm">
          Database
        </Tag>{" "}
        switches flip in seconds with an UPDATE.{" "}
        <Tag type="gray" size="sm">
          Server
        </Tag>{" "}
        switches are environment settings: set them to <Code>false</Code>, <Code>0</Code> or{" "}
        <Code>off</Code>. In production that needs a task restart, so prefer the database switch
        where there is one. <strong>Here</strong> is each switch&apos;s state in this environment.
      </div>
      {isLoading && <p className="aa-launch__sub ds-type-caption">Loading the switches…</p>}
      {isError && (
        <InlineNotification
          kind="error"
          lowContrast
          hideCloseButton
          title="The switches couldn't be loaded."
          subtitle="Reload the page. If it keeps failing, the backend may be down."
        />
      )}
      {groups?.map(group => (
        <section key={group.group} aria-label={group.title}>
          <h3 className="aa-launch__h ds-type-h4">{group.title}</h3>
          <div className="aa-table-wrap">
            <table className="aa-table ds-type-body-compact">
              <thead>
                <tr>
                  <th>Switch</th>
                  <th>Here</th>
                  <th>When it is off</th>
                  <th>Flip it with</th>
                </tr>
              </thead>
              <tbody>
                {group.switches.map(item => (
                  <tr key={item.name}>
                    <td>
                      <Code>{item.name}</Code>
                    </td>
                    <td>
                      <Tag type={item.on ? "green" : "warm-gray"} size="sm">
                        {item.on ? "On" : "Off"}
                      </Tag>
                    </td>
                    <td>
                      {item.off}
                      {!item.defaultOn && item.whyOff && (
                        <span className="aa-table__note">
                          Off unless set to <Code>true</Code>: {item.whyOff}
                        </span>
                      )}
                      {item.note && <span className="aa-table__note">{item.note}</span>}
                    </td>
                    <td>
                      <Tag type={item.how === "db" ? "blue" : "gray"} size="sm">
                        {item.how === "db" ? "Database" : "Server"}
                      </Tag>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      <section aria-label="Turn credit enforcement on or off">
        <h3 className="aa-launch__h ds-type-h4">Turn credit enforcement on or off</h3>
        <p className="aa-launch__sub ds-type-caption">
          No endpoint exists for it. Take a snapshot first. <Code>global_settings.name</Code> may
          not be unique, so use the UPDATE when the row exists. To switch off again, set both to
          false.
        </p>
        <Block>{`INSERT INTO global_settings (name, value, "createdBy", "updatedBy")
VALUES ('assistant_credits', '{"enforcement": true, "warningEmails": true}', 0, 0)
ON CONFLICT DO NOTHING;
UPDATE global_settings
   SET value = '{"enforcement": true, "warningEmails": true}', "updatedAt" = now()
 WHERE name = 'assistant_credits';`}</Block>
      </section>
    </div>
  );
};

/* ---------- Launch checklist ---------- */

interface Step {
  title: string;
  body: React.ReactNode;
  check: string;
  undo: string;
}

const STEPS: Step[] = [
  {
    title: "Announce",
    body: "Tell builders and staff the date, that conversations from before the cutover lose stored memory, that live chatbots pause until their owner completes the go-live checklist, and that old messages are blanked after 90 days.",
    check: "Message sent.",
    undo: "Send a correction.",
  },
  {
    title: "Release the backend, then the dashboards",
    body: (
      <>
        Tag <Code>be-v&lt;x.y.z&gt;</Code> first; migrations run before the swap and everything
        ships dark. Then tag <Code>frontend-v&lt;x.y.z&gt;</Code> (one workflow ships both
        dashboards). Never release the dashboard before the backend. Release the backend with{" "}
        <Code>RESPONDER_AGREEMENT_ENFORCED=false</Code> and remove it once a test responder can
        accept and reply. Do it outside busy hours: a deploy drops requests for a short window.
      </>
    ),
    check: "Health is OK and every new migration id is present.",
    undo: "Roll the task definition back. Do not revert migrations in production.",
  },
  {
    title: "Take a database snapshot",
    body: "After the migrations and before any grant or irreversible step, so it holds the final schema and the old data. It contains customer messages, so delete it by the agreed date.",
    check: "Snapshot status is available.",
    undo: "Restoring means a new instance and copying rows back; a restore of the live instance loses everything written since.",
  },
  {
    title: "Grant starting credits",
    body: (
      <>
        Run the cutover grant as a dry run, read the report with a second person, then run it for
        real. It is safe to repeat. Use <Link to={go("credits")}>Builders &amp; credits</Link>.
      </>
    ),
    check: "Builders granted and budgets set match the dry run.",
    undo: "Reverse a grant with an adjustment, or restore the snapshot. Enforcement is still off, so nothing is blocked yet.",
  },
  {
    title: "Read every dry-run report",
    body: (
      <>
        All read-only: crisis backfill, retention report, Stage 5 migration, unpublish backfill,
        memory cutover, credits. Run them together with{" "}
        <Code>
          npx ts-node -r tsconfig-paths/register src/database/scripts/assistants-cutover-dry-run.ts
        </Code>
        . A count far from what you announced stops the cutover until explained.
      </>
    ),
    check: "Counts match the announcement.",
    undo: "Nothing to undo.",
  },
  {
    title: "Switch features on, one at a time",
    body: "In order: alerts and the crisis job, monitoring, the Stage 5 migration, the crisis-flag backfill, credit enforcement, then the go-live gate. Access lists are set by owners per chatbot after release and start empty. Verify after each.",
    check: "Each feature behaves, and the monitor stays quiet.",
    undo: "Each has its own switch: see Kill switches.",
  },
  {
    title: "Verify, then the irreversible steps",
    body: (
      <>
        Only after the above. See <Link to={go("launch", "data")}>Data clean-up</Link>. Run the
        unpublish backfill last: it is the change customers see.
      </>
    ),
    check: "Snapshot confirmed, monitor quiet, second person signed off.",
    undo: "Snapshot only, for deletions.",
  },
];

export const ChecklistPanel: React.FC = () => (
  <div className="aa-launch" data-testid="aa-checklist">
    <Outside />
    <ol className="aa-steps">
      {STEPS.map((step, i) => (
        <li key={step.title} className="aa-steps__item">
          <span className="aa-steps__n ds-type-body-compact" aria-hidden>
            {i + 1}
          </span>
          <div className="aa-steps__main">
            <h3 className="aa-launch__h ds-type-h4">{step.title}</h3>
            <p className="aa-steps__body ds-type-body-compact">{step.body}</p>
            <p className="aa-steps__meta ds-type-caption">
              <strong>Check:</strong> {step.check}
            </p>
            <p className="aa-steps__meta ds-type-caption">
              <strong>If it goes wrong:</strong> {step.undo}
            </p>
          </div>
        </li>
      ))}
    </ol>
  </div>
);

/* ---------- Data clean-up ---------- */

interface Job {
  title: string;
  what: string;
  run: string;
  kind: "safe" | "visible" | "final";
  needs?: string;
}

const JOBS: Job[] = [
  {
    title: "Retention report",
    what: "Counts per store of what the sweep would erase, and why a real run is blocked.",
    run: "GET /v1/staff/retention/report",
    kind: "safe",
  },
  {
    title: "Crisis-flag backfill",
    what: "Hourly job that flags old conversations. Must finish before the retention sweep can run.",
    run: "ASSISTANT_CRISIS_BACKFILL_DRY_RUN=true to count only",
    kind: "safe",
  },
  {
    title: "Unpublish backfill",
    what: "Pauses live chatbots that fail the go-live gate. Not destructive: each owner goes live again through the gate.",
    run: 'POST /v1/staff/assistants/unpublish-backfill   (dry run is the default; it returns "confirm")  then  ?dryRun=false  {"confirm": <count>, "confirmToken": "<token>"}',
    kind: "visible",
    needs: "Run last: it is the change customers see.",
  },
  {
    title: "Delete memory stored before consent",
    what: "Deletes stored memory (D7). A second run deletes nothing.",
    run: 'POST /v1/staff/memory-cutover   {"dryRun": true}  then  {"dryRun": false, "confirm": <count>, "confirmToken": "<token>"}',
    kind: "final",
    needs: "Counts equal the last dry run. Restore is snapshot only.",
  },
  {
    title: "Retention sweep",
    what: "Blanks message content older than each chatbot's retention (default 90 days). Flagged conversations are kept 12 months.",
    run: "npx ts-node -r tsconfig-paths/register src/database/scripts/assistants-retention-report.ts --apply",
    kind: "final",
    needs:
      "Crisis backfill done, snapshot taken. Restore is snapshot only: keep it until the delete-by date.",
  },
];

const TAGS: Record<Job["kind"], { type: "green" | "red" | "warm-gray"; label: string }> = {
  safe: { type: "green", label: "Safe to repeat" },
  visible: { type: "warm-gray", label: "Customers see it" },
  final: { type: "red", label: "Cannot be undone" },
};

export const DataPanel: React.FC = () => (
  <div className="aa-launch" data-testid="aa-data">
    <Outside />
    <InlineNotification
      kind="warning"
      lowContrast
      hideCloseButton
      title="Before any step marked Cannot be undone or Customers see it:"
      subtitle="repeat its dry run within the last hour, check the monitor is quiet, confirm the snapshot is available, and get a second person's sign-off written down."
    />
    <div className="aa-jobs">
      {JOBS.map(job => (
        <Tile key={job.title} className="aa-job">
          <div className="aa-job__top">
            <h3 className="aa-launch__h ds-type-h4">{job.title}</h3>
            <Tag type={TAGS[job.kind].type} size="sm">
              {TAGS[job.kind].label}
            </Tag>
          </div>
          <p className="aa-job__what ds-type-body-compact">{job.what}</p>
          <Block>{job.run}</Block>
          {job.needs && <p className="aa-job__needs ds-type-caption">{job.needs}</p>}
        </Tile>
      ))}
    </div>
  </div>
);
