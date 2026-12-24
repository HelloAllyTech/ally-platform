import React, { useState } from "react";

import { Information } from "@carbon/icons-react";

import { Link, SidePanel } from "@ally-ui-mono/ui-shared";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import { Button } from "@components/v2";
import type { TemplateAbout as About } from "@types";

import { TEMPLATE_COPY } from "./copy";

import "./templates.css";

const C = TEMPLATE_COPY.about;

type Documents = { title: string }[] | undefined;

/** Whether a template has anything to show under "About this template". */
export const hasAbout = (about: About | null | undefined, documents: Documents): boolean =>
  Boolean(about) || Boolean(documents?.length);

const Section: React.FC<{ title: string; children: React.ReactNode; aside?: React.ReactNode }> = ({
  title,
  children,
  aside,
}) => (
  <section className="ally-templates__about-section">
    <h3 className="ally-templates__about-heading ds-type-label">
      {title}
      {aside}
    </h3>
    {children}
  </section>
);

const Text: React.FC<{ value: string }> = ({ value }) => (
  <p className="ally-templates__about-text">{value}</p>
);

/**
 * "About this template", in the order a builder decides: what it is first, then who it's for, how
 * a chat goes, the science and its evidence, sources, its limits, what to do before it goes live,
 * and the starter documents it adds [LD-0010]. A section with nothing in it is left out.
 */
export const TemplateAboutBody: React.FC<{ about?: About | null; documents?: Documents }> = ({
  about,
  documents,
}) => (
  <div className="ally-templates__about-body" data-testid="template-about-body">
    {about && (
      <>
        <Section title={C.what}>
          <Text value={about.what} />
        </Section>
        <Section title={C.who}>
          <Text value={about.who} />
        </Section>
        <Section title={C.how}>
          <Text value={about.how} />
        </Section>
        <Section
          title={C.science}
          aside={
            C.evidence[about.evidence] ? (
              <Tag type="cool-gray" size="sm" data-testid="template-about-evidence">
                {C.evidence[about.evidence]}
              </Tag>
            ) : null
          }
        >
          <Text value={about.science} />
        </Section>
        {about.sources?.length > 0 && (
          <Section title={C.sources}>
            <ul className="ally-templates__about-list">
              {about.sources.map(source => (
                <li key={source.url}>
                  <Link href={source.url} target="_blank" rel="noopener noreferrer">
                    {source.title}
                    <span className="cds--visually-hidden"> ({C.newTab})</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        )}
        <Section title={C.limits}>
          <Text value={about.limits} />
        </Section>
        <Section title={C.beforeLive}>
          <Text value={about.before_live} />
        </Section>
      </>
    )}
    {documents && documents.length > 0 && (
      <Section title={C.documents}>
        <ul className="ally-templates__about-list" data-testid="template-about-documents">
          {documents.map(d => (
            <li key={d.title}>{d.title}</li>
          ))}
        </ul>
        <p className="ally-small">{C.documentsNote}</p>
      </Section>
    )}
  </div>
);

/**
 * The way into "About this template": a quiet button beside a card or a setup screen, never part
 * of the card itself, so choosing stays the card's one action [FP-1022]. It opens a side panel.
 * Nothing renders when the template has no note and no starter documents.
 */
export const AboutTemplateButton: React.FC<{
  name: string;
  about?: About | null;
  documents?: Documents;
  testId?: string;
}> = ({ name, about, documents, testId }) => {
  const [open, setOpen] = useState(false);
  if (!hasAbout(about, documents)) return null;
  return (
    <>
      <Button
        variant="ghost"
        className="ally-templates__about"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        data-testid={testId}
      >
        <Information size={16} aria-hidden="true" />
        {C.open}
      </Button>
      <SidePanel
        open={open}
        onClose={() => setOpen(false)}
        title={
          <span className="ally-templates__about-title">
            <span>{C.title}</span>
            <span className="ally-small">{name}</span>
          </span>
        }
        width="30rem"
        closeLabel={C.close}
      >
        <TemplateAboutBody about={about} documents={documents} />
      </SidePanel>
    </>
  );
};
