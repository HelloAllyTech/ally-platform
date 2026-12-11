import React, { useState } from "react";

import { useDispatch } from "react-redux";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";

import { InlineLoading, Modal } from "@ally-ui-mono/ui-shared";
import {
  type ProductUpdateSource,
  baseAPI,
  useGetProductUpdateQuery,
  useUpdateProductUpdateMutation,
} from "@api";
import { useGetHubOpportunityQuery } from "@api/productHubRoadmap";
import { TAG_TYPES, en } from "@constants";
import { DigestRecipients } from "@pages/ProductUpdates/DigestRecipients";
import {
  AutomationFacts,
  MergesList,
  ProductUpdateFields,
  useProductUpdateForm,
} from "@pages/ProductUpdates/ProductUpdatePanel";
import { StatusStrip } from "@pages/ProductUpdates/StatusStrip";
import { useProductUpdatesAutomation } from "@pages/ProductUpdates/useProductUpdates";

import { hubPath } from "../hubRoutes";
import { updatesCopy as c } from "./copy";
import { UpdatesList } from "./UpdatesList";
import { useCanSeeUpdates } from "./useHubUpdates";

const btn = {
  primary:
    "cursor-pointer whitespace-nowrap border border-solid border-primary-500 bg-primary-500 px-3.5 py-2 text-sm text-white disabled:cursor-not-allowed disabled:opacity-50",
  ghost:
    "cursor-pointer whitespace-nowrap border border-solid border-primary-500 bg-white px-3.5 py-2 text-sm text-primary-500 disabled:cursor-not-allowed disabled:opacity-50",
};

const Card: React.FC<{ title: string; testId?: string; children: React.ReactNode }> = ({
  title,
  testId,
  children,
}) => (
  <section
    data-testid={testId}
    aria-label={title}
    className="mb-3.5 border border-solid border-border-light bg-white px-[18px] py-3.5"
  >
    <h2 className="m-0 mb-2 text-xs font-semibold uppercase tracking-[.3px] text-typography-700">
      {title}
    </h2>
    {children}
  </section>
);

/** Someone who can't open Product updates: wait while permissions load, then say so. */
const NotOpen: React.FC<{ accessKnown: boolean }> = ({ accessKnown }) =>
  accessKnown ? (
    <p className="m-0 p-6 text-sm text-typography-700">{c.notOpen}</p>
  ) : (
    <div className="p-6">
      <InlineLoading />
    </div>
  );

/**
 * The bar above every Updates page: the old page's status strip (Schedule, Last run and its error,
 * Merges still being processed, Public, Waiting on release, Run now), and "Daily email", which opens
 * the old recipients editor. When a run finishes, every update list is fetched again.
 */
const UpdatesStrip: React.FC = () => {
  const dispatch = useDispatch();
  const { automation, isStatusError, running } = useProductUpdatesAutomation(() => {
    dispatch(baseAPI.util.invalidateTags([TAG_TYPES.PRODUCT_UPDATES]));
  });
  const [emailOpen, setEmailOpen] = useState(false);
  return (
    <>
      <StatusStrip
        status={automation}
        running={running}
        isError={isStatusError}
        className="border-0 border-b border-solid border-border-light bg-white px-4 py-3 md:px-6"
        trailing={
          <button
            type="button"
            onClick={() => setEmailOpen(true)}
            className="cursor-pointer border-0 bg-transparent p-0 text-sm text-primary-500 hover:text-primary-600 hover:underline"
          >
            {c.dailyEmail}
          </button>
        }
      />
      <Modal
        open={emailOpen}
        passiveModal
        size="md"
        modalHeading={en.productUpdates.recipients.title}
        onRequestClose={() => setEmailOpen(false)}
        closeButtonLabel={c.dailyEmailClose}
      >
        {emailOpen && <DigestRecipients className="" />}
      </Modal>
    </>
  );
};

/**
 * /product-hub/updates. On a phone the page is the list; beside the desktop panel, which already
 * lists the updates, it only says what to do.
 */
export const UpdatesHome: React.FC = () => {
  const { allowed, accessKnown } = useCanSeeUpdates();
  if (!allowed) return <NotOpen accessKnown={accessKnown} />;
  return (
    <div className="flex h-full flex-col" data-testid="hub-updates-home">
      <UpdatesStrip />
      <div className="flex min-h-0 flex-1 md:hidden">
        <UpdatesList phone />
      </div>
      <p className="m-0 hidden p-6 text-sm text-typography-700 md:block">{c.pick}</p>
    </div>
  );
};

/** `OPP-0142` codes in the merges' commit subjects (how Builder and people name their work). */
export const opportunityCodes = (sources: ProductUpdateSource[] | undefined): string[] => {
  const codes = new Set<string>();
  for (const s of sources ?? []) {
    for (const subject of s.subjects) {
      for (const m of subject.matchAll(/\bOPP-(\d{1,6})\b/gi)) {
        codes.add(`OPP-${m[1].padStart(4, "0")}`);
      }
    }
  }
  return [...codes].sort();
};

/** A link to an Opportunity in the Hub, with its title once the Hub has answered. */
const OpportunityLink: React.FC<{ code: string }> = ({ code }) => {
  const { currentData } = useGetHubOpportunityQuery(code);
  return (
    <li>
      <Link to={hubPath.opportunity(code)} className="text-primary-500 hover:text-primary-600">
        {currentData?.title ? `${code} · ${currentData.title}` : code}
      </Link>
    </li>
  );
};

/**
 * /product-hub/updates/:id (board HubUpdates): the strip, then the update itself to correct (the
 * old side panel's fields, limits and save rule: only changed fields are sent, and the server locks
 * them), its merges, and on the right what the automation decided and the Opportunities its merges
 * name.
 */
export const UpdatePage: React.FC = () => {
  const { id = "" } = useParams<{ id: string }>();
  const { allowed, accessKnown } = useCanSeeUpdates();
  // `currentData`: never the previous update's while another one loads.
  const {
    currentData: update,
    isError,
    error,
    isFetching,
    refetch,
  } = useGetProductUpdateQuery(id, { skip: !allowed || !id });
  const form = useProductUpdateForm(update ?? null);
  const [saveUpdate, { isLoading: isSaving }] = useUpdateProductUpdateMutation();
  const t = en.productUpdates;

  if (!allowed) return <NotOpen accessKnown={accessKnown} />;

  let body: React.ReactNode;
  if (update && form.values) {
    const { values, set, changes, dirty, invalidReason, reset } = form;
    const save = async () => {
      if (!dirty || invalidReason) return;
      const result = await saveUpdate({ id: update.id, data: changes });
      if ("error" in result && result.error) {
        toast.error(t.toasts.saveFailed);
        return;
      }
      toast.success(t.toasts.saved);
    };
    const codes = opportunityCodes(update.sources);
    body = (
      <div className="flex flex-col gap-5 px-4 py-4 md:px-6 lg:flex-row">
        <div className="min-w-0 flex-1">
          <Card title={c.sections.update} testId="hub-update-edit">
            <div className="flex flex-col gap-4">
              <ProductUpdateFields values={values} set={set} />
            </div>
            {invalidReason && (
              <p className="m-0 mt-3 text-sm text-destructive-500" role="status">
                {invalidReason}
              </p>
            )}
            <div className="mt-3.5 flex gap-2">
              <button
                type="button"
                className={btn.primary}
                disabled={!dirty || Boolean(invalidReason) || isSaving}
                onClick={() => void save()}
              >
                {isSaving ? c.saving : c.save}
              </button>
              <button
                type="button"
                className={btn.ghost}
                disabled={!dirty || isSaving}
                onClick={reset}
              >
                {c.cancel}
              </button>
            </div>
          </Card>
          <Card title={`${c.sections.merges} (${update.sourceCount})`} testId="hub-update-merges">
            <MergesList sources={update.sources} isLoading={false} isError={false} />
          </Card>
        </div>
        <aside className="shrink-0 lg:w-[300px]">
          <Card title={c.sections.automation} testId="hub-update-automation">
            <div className="flex flex-col gap-2">
              <AutomationFacts update={update} />
            </div>
            <p className="m-0 mt-2 text-sm text-typography-700">{c.lockNote}</p>
          </Card>
          {codes.length > 0 && (
            <Card title={c.sections.linked} testId="hub-update-linked">
              <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
                {codes.map(code => (
                  <OpportunityLink key={code} code={code} />
                ))}
              </ul>
            </Card>
          )}
        </aside>
      </div>
    );
  } else if (isError && !isFetching) {
    const missing = (error as { status?: number } | undefined)?.status === 404;
    body = (
      <p className="m-0 p-6 text-sm text-typography-700">
        {missing ? c.notFound : c.loadFailed}{" "}
        {!missing && (
          <button
            type="button"
            onClick={() => void refetch()}
            className="border-0 bg-transparent p-0 text-sm text-primary-500 underline"
          >
            {c.retry}
          </button>
        )}
      </p>
    );
  } else {
    body = (
      <div className="p-6">
        <InlineLoading />
      </div>
    );
  }

  return (
    <div data-testid="hub-update-page">
      <UpdatesStrip />
      <Link
        to={hubPath.updates()}
        className="mx-4 mt-3 inline-block text-sm text-primary-500 no-underline md:hidden"
      >
        {c.back}
      </Link>
      {body}
    </div>
  );
};
