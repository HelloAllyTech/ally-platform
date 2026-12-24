import React, { Suspense } from "react";

import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { Switch, Tabs } from "@ally-ui-mono/ui-shared";
import { ContentSwitcher } from "@components/design-system-v2/adapters/Controls";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";

import "./adminHub.css";

/** One screen inside a section, picked with the section's view switcher (`?view=<id>`). */
export interface HubView {
  id: string;
  label: string;
  /** One line under the switcher saying what the selected view is for. */
  hint?: string;
  Panel: React.ComponentType;
}

/** One section tab of a hub (`<base>/<id>`). `Access` is whatever the hub's grants check reads. */
export interface HubSection<Id extends string = string, Access = unknown> {
  id: Id;
  label: string;
  purpose: string;
  tasks?: readonly string[];
  /** Whether this person may use the section at all. */
  allowed: (access: Access) => boolean;
  views: HubView[];
  /** A cross-link shown under the section's intro. */
  note?: { text: string; linkLabel: string; to: { section: Id; view?: string } };
}

/** The wording a hub supplies; the shell has none of its own. */
export interface HubCopy {
  title: string;
  subtitle: string;
  viewsLabel: string;
  noAccessTitle: string;
  /** Optional: some hubs say only the title. */
  noAccessBody?: string;
}

/**
 * Any hub's sections, as the shell sees them. The shell never calls `allowed` (the hub filters
 * first), so its parameter is `never` and every hub's own access type fits.
 */
type AnySection = HubSection<string, never>;

export const hubPath = (base: string, section: string, view?: string): string =>
  `${base}/${section}${view ? `?view=${view}` : ""}`;

interface AdminHubProps {
  /** The hub's route, e.g. `/assistants-admin`; sections live at `<base>/:section`. */
  base: string;
  copy: HubCopy;
  /** Only the sections this person may use, in display order. */
  sections: readonly AnySection[];
  /** True while the grants that decide `sections` are still loading. */
  loading: boolean;
  /** The section every hub opens on; it is open to anyone who can reach the hub. */
  homeId?: string;
  /** `data-testid` of the page; `-loading` and `-no-access` are appended for those states. */
  testId: string;
  /** Prefix of each view switch's and panel's `data-testid` (`<prefix>-view-<id>`). */
  testIdPrefix: string;
}

/**
 * The shell of an admin hub: one sidebar item that opens a page of section tabs, each section a
 * job, and inside a section with several screens a smaller view switcher. The section is in the
 * path and the view in `?view=`, so every place has a link that survives a reload. A section the
 * person can't use is not passed in; a direct link to one goes to the home section.
 */
export const AdminHub: React.FC<AdminHubProps> = ({
  base,
  copy,
  sections,
  loading,
  homeId = "overview",
  testId,
  testIdPrefix,
}) => {
  const { section: sectionParam } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();

  if (loading) {
    return (
      <div className="hub" data-testid={`${testId}-loading`}>
        <SkeletonText paragraph lineCount={4} />
      </div>
    );
  }

  // The home section is open to everyone who can reach the hub; with nothing else it is a notice.
  const reachable = sections.filter(s => s.id !== homeId);
  if (!reachable.length) {
    return (
      <div className="hub" data-testid={`${testId}-no-access`}>
        <h1 className="hub__title ds-type-h2">{copy.noAccessTitle}</h1>
        {copy.noAccessBody && <p className="hub__lede ds-type-body-compact">{copy.noAccessBody}</p>}
      </div>
    );
  }

  const section = sections.find(s => s.id === sectionParam);
  if (!section) return <Navigate to={`${base}/${homeId}`} replace />;

  const view = section.views.find(v => v.id === params.get("view")) ?? section.views[0];
  const Panel = view.Panel;
  const goToSection = (id: string) => navigate(`${base}/${id}`);
  const goToView = (id: string) =>
    setParams(id === section.views[0].id ? {} : { view: id }, { replace: true });

  return (
    <div className="hub" data-testid={testId}>
      <header className="hub__head">
        <h1 className="hub__title ds-type-h2">{copy.title}</h1>
        <p className="hub__lede ds-type-body-compact">{copy.subtitle}</p>
      </header>

      <Tabs
        items={sections.map(s => ({ id: s.id, label: s.label }))}
        activeId={section.id}
        onChange={goToSection}
        showCount={false}
      />

      <div className="hub__body">
        {section.id !== homeId && (
          <SectionHeader base={base} section={section} sections={sections} />
        )}

        {section.views.length > 1 && (
          <div className="hub__views">
            {/* FX21 TA-27: each view keeps its whole label. Squeezed into the row, nine labels were
                cut at 1440 and single letters at 390; now the row scrolls sideways instead. */}
            <div className="hub__views-row" data-testid={`${testIdPrefix}-views-row`}>
              <ContentSwitcher
                size="md"
                aria-label={copy.viewsLabel}
                selectedIndex={section.views.indexOf(view)}
                onChange={(e: { name?: string | number }) => goToView(String(e.name))}
              >
                {section.views.map(v => (
                  <Switch
                    key={v.id}
                    name={v.id}
                    text={v.label}
                    data-testid={`${testIdPrefix}-view-${v.id}`}
                  />
                ))}
              </ContentSwitcher>
            </div>
            {view.hint && <p className="hub__hint ds-type-body-compact">{view.hint}</p>}
          </div>
        )}

        <Suspense fallback={<SkeletonText paragraph lineCount={6} />}>
          <div
            className="hub__panel"
            data-testid={`${testIdPrefix}-panel-${section.id}-${view.id}`}
          >
            <Panel />
          </div>
        </Suspense>
      </div>
    </div>
  );
};

const SectionHeader: React.FC<{
  base: string;
  section: AnySection;
  sections: readonly AnySection[];
}> = ({ base, section, sections }) => {
  const target = section.note && sections.find(s => s.id === section.note?.to.section);
  return (
    <div className="hub__section-head">
      <h2 className="hub__section-title ds-type-h3">{section.label}</h2>
      <p className="hub__purpose ds-type-body-compact">{section.purpose}</p>
      {section.tasks && section.tasks.length > 0 && (
        <ul className="hub__tasks" aria-label="Jobs in this section">
          {section.tasks.map(t => (
            <li key={t} className="ds-type-caption">
              {t}
            </li>
          ))}
        </ul>
      )}
      {section.note && target && (
        <p className="hub__note ds-type-body-compact">
          {section.note.text}{" "}
          <Link to={hubPath(base, section.note.to.section, section.note.to.view)}>
            {section.note.linkLabel}
          </Link>
          .
        </p>
      )}
    </div>
  );
};
