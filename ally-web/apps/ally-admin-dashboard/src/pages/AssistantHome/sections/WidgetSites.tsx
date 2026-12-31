import React from "react";

import { useGetWidgetSitesQuery } from "@api";

import { plural } from "../../Credits/format";
import { fill } from "../../Onboarding/copy";
import { CHANNELS_COPY } from "../copy/channels";
import { TF1_COPY } from "../copy/tf1";
import { Group } from "../fields";

const t = CHANNELS_COPY.sites;

const day = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/**
 * "Sites it has loaded on" (stage 7): the widget may load on any site, so the owner sees where it
 * has been. Editors only (the route is editor+); nothing shows for a viewer.
 */
export const WidgetSites: React.FC<{
  botId: string;
  canEdit: boolean;
  /** TF1: a public page needs no sign-in, so the hint mustn't say it does. */
  pageAccess?: string;
}> = ({ botId, canEdit, pageAccess }) => {
  const { data, isLoading, isError } = useGetWidgetSitesQuery(botId, { skip: !canEdit });
  if (!canEdit) return null;
  const sites = data?.sites ?? [];
  return (
    <Group
      title={t.title}
      hint={pageAccess === "public" ? TF1_COPY.access.sitesHintPublic : t.hint}
      testId="widget-sites"
    >
      {isError ? (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {t.loadFailed}
        </p>
      ) : isLoading ? null : sites.length === 0 ? (
        <p className="ally-field__hint ds-type-body-compact">{t.empty}</p>
      ) : (
        <ul className="ally-home__domains">
          {sites.map(site => (
            <li key={site.host}>
              <span className="ally-home__strong">{site.host}</span>
              <span className="ds-type-body-compact text-ds-muted">
                {fill(t.lastSeen, { date: day(site.lastSeen) })} · {plural(site.loadCount, t.loads)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Group>
  );
};
